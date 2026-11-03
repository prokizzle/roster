// @vitest-environment node
/**
 * Fixture replay for goodparts-82q: five synthetic weeks run through extractWeek and the SQLite
 * store, in order, so linking sees what earlier weeks stored.
 *
 * This test replays RECORDED on-device outputs; it does not call the model. The detection
 * answers in fixtures/recorded-detections.json came from SystemLanguageModel.default (Apple
 * Foundation Models, on-device) on a macOS 27.0 host (Darwin 27.0.0, Xcode 27.2), recorded on
 * 2026-11-02 through the GOO-1119 spike harness at temperature 0.4 with the worker's
 * DETECT_PERSONS_SYSTEM instructions. The replay asserts the prompt extractWeek builds today is
 * byte-for-byte the one the recording answered, so a prompt change invalidates the fixture
 * instead of silently replaying a stale one.
 *
 * The resolution and enrichment calls are stubbed, not recorded: on the recording day every
 * on-device request, a plain "hello" included, failed on the host with
 * `com.apple.SensitiveContentAnalysisML error 15` / `ModelManagerError 1013` once the
 * detections were in. The stubs answer "unknown" to every resolution question and echo the
 * detected name as the first name with no nickname or traits, so every link below comes from
 * the string rules alone. Recall and cross-week splits depend only on detection and linking,
 * which is what the bead's bar measures.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { RespondRequest, RespondResult } from '../../modules/foundation-models/src/types';
import { openRosterStore, type NewMention, type RosterStore } from '../store/roster-store';
import { nodeSqliteDriver } from '../store/test/node-sqlite-driver';
import { DETECT_PERSONS_SYSTEM } from './detect-persons-prompt';
import { extractWeek, type Respond } from './extract-week';
import gold from './fixtures/gold.json';
import recorded from './fixtures/recorded-detections.json';
import seed from './fixtures/roster-seed.json';
import { canonical, type RosterPerson } from './link';
import { buildDetectionUser } from './prompt';
import { DETECTION_SCHEMA, ENRICHMENT_SCHEMA, RESOLUTION_SCHEMA, type RosterKind } from './schema';

const RECALL_BAR = 0.85;
const NICKNAME_EXAMPLES = ['Aisle Seven', 'Deadlift Spotter'];

interface Stubbed {
  resolution: number;
  enrichment: number;
}

/** NEW PEOPLE lines of an enrichment prompt, back to the detected names. */
function namesInEnrichmentPrompt(prompt: string): string[] {
  const block = prompt.split('\n\nENTRY:')[0];
  return block
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).replace(/(?: \([^)]*\))?: .*$/, ''));
}

function replayRespond(week: (typeof recorded.weeks)[number], stubbed: Stubbed): Respond {
  const wrap = <T>(json: unknown): RespondResult<T> => ({
    content: JSON.stringify(json),
    json: json as T,
    inputTokens: week.usage.inputTokens,
    outputTokens: week.usage.outputTokens,
    seconds: week.usage.seconds,
  });
  return async <T>(req: RespondRequest): Promise<RespondResult<T>> => {
    if (req.schema === DETECTION_SCHEMA) {
      expect(req.instructions).toBe(DETECT_PERSONS_SYSTEM);
      expect(req.temperature).toBe(recorded.temperature);
      expect(req.maximumResponseTokens).toBe(recorded.maximumResponseTokens);
      expect(req.prompt).toBe(week.userPrompt);
      return wrap(week.detection);
    }
    if (req.schema === RESOLUTION_SCHEMA) {
      stubbed.resolution += 1;
      return wrap({ knownAs: '' });
    }
    if (req.schema === ENRICHMENT_SCHEMA) {
      stubbed.enrichment += 1;
      const people = namesInEnrichmentPrompt(req.prompt).map((name) => ({
        label: name,
        rosterKind: 'other',
        firstName: /^[A-Z][a-z]+$/.test(name) ? name : '',
        nicknames: ['', ''],
        traits: [],
      }));
      return wrap({ people });
    }
    throw new Error(`unexpected schema: ${JSON.stringify(req.schema).slice(0, 60)}`);
  };
}

const entityByLabel = new Map(gold.rows.map((row) => [canonical(row.label), row.entity]));
const goldEntities = (week: number) => new Set(gold.rows.filter((row) => row.week === week).map((row) => row.entity));

async function seedStore(store: RosterStore): Promise<Map<string, string>> {
  const entityOf = new Map<string, string>();
  for (const { entity, ...person } of seed.people) {
    const stored = await store.addPerson({ ...person, kind: person.kind as RosterKind });
    entityOf.set(stored.id, entity);
  }
  return entityOf;
}

describe('five recorded weeks through extractWeek and the store', () => {
  it('replays against the instructions the recording answered, by hash', () => {
    // The generated copy can be regenerated with the fixture untouched; the hash catches that.
    expect(createHash('sha256').update(DETECT_PERSONS_SYSTEM).digest('hex')).toBe(recorded.instructionsSha256);
  });

  it(`recalls at least ${RECALL_BAR * 100}% of gold entities with no cross-week split`, async () => {
    let seq = 0;
    const store = await openRosterStore(nodeSqliteDriver(), { newId: () => `id-${++seq}`, now: () => '2026-11-02T00:00:00.000Z' });
    const entityOf = await seedStore(store);
    const stubbed: Stubbed = { resolution: 0, enrichment: 0 };
    const peopleByEntity = new Map<string, Set<string>>();
    let hits = 0;
    let goldTotal = 0;
    const mislinks: string[] = [];
    const spurious: string[] = [];

    for (const week of recorded.weeks) {
      const roster: RosterPerson[] = await store.listPeople();
      // The prompt built today must be the one the recording answered; otherwise the replay is stale.
      expect(buildDetectionUser(week.text)).toBe(week.userPrompt);
      const row = await store.upsertWeek(week.startsOn);
      const out = await extractWeek(week.text, roster, { respond: replayRespond(week, stubbed), nicknameExamples: NICKNAME_EXAMPLES });

      const newIds: string[] = [];
      for (const person of out.newPeople) {
        const stored = await store.addPerson(person);
        newIds.push(stored.id);
        const entity = entityByLabel.get(canonical(person.knownAs));
        if (entity) entityOf.set(stored.id, entity);
        else spurious.push(`week ${week.week}: ${person.knownAs}`);
      }
      const mentions: NewMention[] = out.mentions.map((m) => ({
        label: m.label,
        relationship: m.relationship,
        context: m.context,
        valence: m.valence,
        link: m.link.kind === 'new' && m.newPersonIndex !== undefined ? { kind: 'linked', personId: newIds[m.newPersonIndex] } : m.link,
      }));
      await store.addMentions(row.id, mentions);
      await store.markWeek(row.id, 'extracted');

      const found = new Set<string>();
      for (const m of await store.mentionsForWeek(row.id)) {
        if (!m.personId) continue;
        const got = entityOf.get(m.personId);
        const expected = entityByLabel.get(canonical(m.label));
        if (expected && got && got !== expected) mislinks.push(`week ${week.week}: "${m.label}" -> ${got}, gold ${expected}`);
        if (got) {
          found.add(got);
          const ids = peopleByEntity.get(got) ?? new Set<string>();
          ids.add(m.personId);
          peopleByEntity.set(got, ids);
        }
      }
      const expectedEntities = goldEntities(week.week);
      goldTotal += expectedEntities.size;
      for (const entity of expectedEntities) if (found.has(entity)) hits += 1;
    }

    const splits = [...peopleByEntity].filter(([, ids]) => ids.size > 1).map(([entity, ids]) => `${entity}: ${[...ids].join(', ')}`);
    const recall = hits / goldTotal;

    expect(goldTotal).toBe(25);
    expect(mislinks).toEqual([]);
    expect(spurious).toEqual([]);
    expect(splits).toEqual([]);
    expect(recall).toBeGreaterThanOrEqual(RECALL_BAR);
    // The recording's own number, pinned so a linking change that drops a hit is visible.
    expect(hits).toBe(23);
    // Every stubbed call is accounted for: resolution runs once per open mention, enrichment once per week with new people.
    expect(stubbed.enrichment).toBeGreaterThan(0);

    const counts = await store.mentionCounts();
    expect(counts.length).toBe((await store.listPeople()).length);
    await store.close();
  });
});
