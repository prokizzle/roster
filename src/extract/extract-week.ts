import type { RespondRequest, RespondResult } from '../../modules/foundation-models/src/types';
import type { NewPerson } from '../store/roster-store';
import { DETECT_PERSONS_SYSTEM } from './detect-persons-prompt';
import { canonical, linkMention, type LinkResult, type RosterPerson, type TieBreak } from './link';
import {
  buildDetectionUser,
  buildEnrichmentUser,
  buildResolutionUser,
  enrichmentInstructions,
  knownSubjectsFor,
  RESOLUTION_INSTRUCTIONS,
  STANDINGS_LINE,
} from './prompt';
import {
  type DetectedMention,
  DETECTION_SCHEMA,
  ENRICHMENT_SCHEMA,
  parseDetection,
  parseEnrichment,
  parseResolution,
  RESOLUTION_SCHEMA,
} from './schema';

/**
 * One week of notes through the on-device pipeline (goodparts-82q): detect people with the
 * Roster's DETECT_PERSONS_SYSTEM, link each mention to the roster by the string rules, ask the model with the
 * roster in the prompt only for what those rules leave open, and describe the people who are
 * new in one more call. Pure over `deps.respond`: no store, no network, nothing leaves the
 * caller's hands. persistWeekExtraction (below) writes the result.
 */

/** Matches GOO-1119's recordings; the fixture replay in fixtures/ was taken at this value. */
export const EXTRACTION_TEMPERATURE = 0.4;
export const DETECTION_MAX_TOKENS = 2048;
export const ENRICHMENT_MAX_TOKENS = 1024;
export const RESOLUTION_MAX_TOKENS = 64;

export type Respond = <T>(request: RespondRequest) => Promise<RespondResult<T>>;

export interface ExtractDeps {
  respond: Respond;
  /** The seed pack's nickname examples (src/seed), for the enrichment instructions. */
  nicknameExamples: readonly string[];
  /** Optional similarity seam for an ambiguous mention; asked before the model is. */
  tieBreak?: TieBreak;
}

export interface ExtractedMention {
  label: string;
  relationship: string;
  context: string;
  valence: number | null;
  link: LinkResult;
  /** For a `new` link: the index into `newPeople` this mention belongs to. */
  newPersonIndex?: number;
}

export interface Usage {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  seconds: number;
}

export interface WeekExtraction {
  mentions: ExtractedMention[];
  newPeople: NewPerson[];
  usage: Usage;
}

const standingsLines = (text: string): string[] => text.split('\n').filter((l) => STANDINGS_LINE.test(l.trim()));

export async function extractWeek(text: string, roster: readonly RosterPerson[], deps: ExtractDeps): Promise<WeekExtraction> {
  const usage: Usage = { calls: 0, inputTokens: 0, outputTokens: 0, seconds: 0 };
  const call = async <T>(request: Omit<RespondRequest, 'target' | 'temperature'>): Promise<T | undefined> => {
    const result = await deps.respond<T>({ target: 'onDevice', temperature: EXTRACTION_TEMPERATURE, ...request });
    usage.calls += 1;
    usage.inputTokens += result.inputTokens;
    usage.outputTokens += result.outputTokens;
    usage.seconds += result.seconds;
    return result.json;
  };

  const detected = parseDetection(
    await call({ instructions: DETECT_PERSONS_SYSTEM, prompt: buildDetectionUser(text), schema: DETECTION_SCHEMA, maximumResponseTokens: DETECTION_MAX_TOKENS }),
  ).filter((m) => m.kind === 'person');

  const knownSubjects = knownSubjectsFor(roster);
  // known_as is not unique; an answer that names two rows stays ambiguous rather than picking one.
  const idsByKnownAs = new Map<string, string[]>();
  for (const p of roster) idsByKnownAs.set(p.knownAs, [...(idsByKnownAs.get(p.knownAs) ?? []), p.id]);
  const resolveWithRoster = async (m: DetectedMention): Promise<LinkResult> => {
    const byRules = await linkMention(m.name, roster, deps.tieBreak);
    if (byRules.kind === 'linked' || roster.length === 0) return byRules;
    const answer = parseResolution(
      await call({ instructions: RESOLUTION_INSTRUCTIONS, prompt: buildResolutionUser(m, knownSubjects), schema: RESOLUTION_SCHEMA, maximumResponseTokens: RESOLUTION_MAX_TOKENS }),
      knownSubjects,
    );
    const ids = answer === null ? [] : (idsByKnownAs.get(answer) ?? []);
    if (ids.length === 1) return { kind: 'linked', personId: ids[0] };
    if (ids.length > 1) return { kind: 'ambiguous', candidateIds: ids };
    return byRules.kind === 'ambiguous' ? byRules : { kind: 'new' };
  };

  const mentions: ExtractedMention[] = [];
  const newKeys: string[] = [];
  const newSeeds: DetectedMention[] = [];
  for (const m of detected) {
    const link = await resolveWithRoster(m);
    const mention: ExtractedMention = { label: m.name, relationship: m.relationship, context: m.context, valence: m.valence, link };
    if (link.kind === 'new') {
      const key = canonical(m.name);
      let index = newKeys.indexOf(key);
      if (index === -1) {
        index = newKeys.push(key) - 1;
        newSeeds.push(m);
      }
      mention.newPersonIndex = index;
    }
    mentions.push(mention);
  }

  let enriched = new Map<string, ReturnType<typeof parseEnrichment>[number]>();
  if (newSeeds.length > 0) {
    const people = parseEnrichment(
      await call({ instructions: enrichmentInstructions(deps.nicknameExamples), prompt: buildEnrichmentUser(text, newSeeds), schema: ENRICHMENT_SCHEMA, maximumResponseTokens: ENRICHMENT_MAX_TOKENS }),
      standingsLines(text),
    );
    enriched = new Map(people.map((p) => [canonical(p.label), p]));
  }

  const newPeople: NewPerson[] = newSeeds.map((seed, i) => {
    const e = enriched.get(newKeys[i]);
    return {
      knownAs: seed.name,
      kind: e?.rosterKind ?? 'other',
      nickname: e?.nicknames[0] ?? null,
      firstName: e?.firstName ?? null,
      traits: e?.traits ?? [],
      // Only the label the writer used. A relationship word ("friend") is a classification, not a
      // name for this person; as an alias it would make a later "my friend" an exact match.
      aliases: [seed.name],
    };
  });

  return { mentions, newPeople, usage };
}
