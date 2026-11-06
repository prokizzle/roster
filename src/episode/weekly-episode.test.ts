// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { RespondResult } from '../../modules/foundation-models/src/types';
import { recordingRespond } from './test/recording-respond';
import { loadSeedPack } from '../seed';
import { openRosterStore, type RosterStore } from '../store/roster-store';
import { nodeSqliteDriver } from '../store/test/node-sqlite-driver';
import { EmptyCastError, weeklyEpisode } from './weekly-episode';

const answer = async (): Promise<RespondResult<unknown>> => {
  const json = { title: 'Spotter Season', episode: 'Theo moved up. You noticed.' };
  return { content: JSON.stringify(json), json, inputTokens: 1, outputTokens: 1, seconds: 1 };
};
const deps = () => ({
  pack: loadSeedPack(),
  ...recordingRespond(answer),
  availability: async () => ({ status: 'unavailable', reason: 'entitlementMissing' }) as const,
  quotaUsage: async () => ({ status: 'entitlementMissing' }) as const,
});

async function seeded(now: () => string = () => '2026-11-03T00:00:00.000Z'): Promise<RosterStore> {
  let n = 0;
  const store = await openRosterStore(nodeSqliteDriver(), { newId: () => `id-${++n}`, now });
  const theo = await store.addPerson({ knownAs: 'Theo from the gym', kind: 'roster', nickname: 'Deadlift Spotter', firstName: 'Theo', traits: ['patient'], aliases: [] });
  const marcus = await store.addPerson({ knownAs: 'Marcus the ER nurse', kind: 'roster', nickname: 'Night Shift', firstName: 'Marcus', traits: ['calm'], aliases: [] });
  const w1 = await store.upsertWeek('2026-09-07');
  const w2 = await store.upsertWeek('2026-09-14');
  const m = (personId: string, valence: number) => ({ label: 'x', relationship: '', context: 'notes', valence, link: { kind: 'linked' as const, personId } });
  await store.addMentions(w1.id, [m(marcus.id, 0), m(marcus.id, 0), m(theo.id, 0)]);
  await store.addMentions(w2.id, [m(theo.id, 0.5), m(theo.id, 0.5), m(marcus.id, -0.5)]);
  await store.markWeek(w1.id, 'extracted');
  await store.markWeek(w2.id, 'extracted');
  return store;
}

describe('weeklyEpisode', () => {
  it('writes the week from the store, scrubs it, saves it, and returns the saved copy next time', async () => {
    const store = await seeded();
    const d = deps();
    const first = await weeklyEpisode(store, '2026-09-14', d);
    expect(first.source).toBe('written');
    expect(first.episode.text).toContain('Deadlift Spotter moved up. You noticed.');
    expect(first.episode.text).toContain('1. Deadlift Spotter, moved up');
    expect(first.episode.text).toContain('2. Night Shift, slipped');
    expect(first.episode.text).not.toMatch(/\b(Theo|Marcus)\b/);
    expect(d.calls[0].prompt).not.toMatch(/\b(Theo|Marcus)\b/);
    const again = await weeklyEpisode(store, '2026-09-14', deps());
    expect(again.source).toBe('stored');
    expect(again.episode.text).toBe(first.episode.text);
    expect(d.calls).toHaveLength(1);
    await store.close();
  });

  it('rewrites a stored episode when the week was extracted again after it was written', async () => {
    let tick = 0;
    const store = await seeded(() => new Date(Date.UTC(2026, 10, 3, 0, 0, tick++)).toISOString());
    const first = await weeklyEpisode(store, '2026-09-14', deps());
    expect(first.source).toBe('written');
    const week = (await store.listWeeks()).find((w) => w.startsOn === '2026-09-14');
    if (!week) throw new Error('week missing');
    await store.addMentions(week.id, [{ label: 'x', relationship: '', context: 'notes', valence: -1, link: { kind: 'linked', personId: 'id-1' } }]);
    await store.markWeek(week.id, 'extracted');
    const d = deps();
    const again = await weeklyEpisode(store, '2026-09-14', d);
    expect(again.source).toBe('written');
    expect(d.calls).toHaveLength(1);
    await store.close();
  });

  it('rewrites a stored episode when an earlier input week is extracted again (goodparts-4uq0)', async () => {
    const store = await seeded();
    const first = await weeklyEpisode(store, '2026-09-14', deps());
    expect(first.source).toBe('written');
    const earlier = (await store.listWeeks()).find((w) => w.startsOn === '2026-09-07');
    if (!earlier) throw new Error('week missing');
    // A note on the earlier week reopens it; extraction then rewrites its mentions and marks it.
    await store.addNote(earlier.id, '2026-09-08', 'Marcus again.');
    const revision = await store.weekRevision(earlier.id);
    await store.replaceMentions(earlier.id, [{ label: 'x', relationship: '', context: 'notes', valence: 1, link: { kind: 'linked', personId: 'id-2' } }]);
    expect(await store.markWeekIfUnchanged(earlier.id, revision, 'extracted')).toBe(true);
    const d = deps();
    const again = await weeklyEpisode(store, '2026-09-14', d);
    expect(again.source).toBe('written');
    expect(d.calls).toHaveLength(1);
    expect(again.episode.inputs).toEqual(expect.arrayContaining([{ weekId: earlier.id, revision }]));
    await weeklyEpisode(store, '2026-09-14', d);
    expect(d.calls).toHaveLength(1);
    await store.close();
  });

  it('rewrites next time when an input week is extracted again while the episode is being written (goodparts-4uq0)', async () => {
    const store = await seeded();
    const earlier = (await store.listWeeks()).find((w) => w.startsOn === '2026-09-07');
    if (!earlier) throw new Error('week missing');
    const racing = {
      ...deps(),
      ...recordingRespond(async () => {
        // Extraction finishes on the earlier week after this write read its revision and mentions.
        await store.addNote(earlier.id, '2026-09-08', 'Marcus again.');
        await store.replaceMentions(earlier.id, []);
        await store.markWeekIfUnchanged(earlier.id, await store.weekRevision(earlier.id), 'extracted');
        return answer();
      }),
    };
    const first = await weeklyEpisode(store, '2026-09-14', racing);
    expect(first.source).toBe('written');
    const d = deps();
    const again = await weeklyEpisode(store, '2026-09-14', d);
    expect(again.source).toBe('written');
    expect(d.calls).toHaveLength(1);
    await store.close();
  });

  it('rewrites next time when a note lands after the week rows are read and extraction finishes during the model call (goodparts-4uq0)', async () => {
    const store = await seeded();
    const own = (await store.listWeeks()).find((w) => w.startsOn === '2026-09-14');
    if (!own) throw new Error('week missing');
    let noted = false;
    // The week rows are read once, in listWeeks; the first mentions read is the earliest later moment.
    const racing: RosterStore = {
      ...store,
      async mentionsForWeek(weekId) {
        if (!noted) {
          noted = true;
          await store.addNote(own.id, '2026-09-15', 'Theo again.');
        }
        return store.mentionsForWeek(weekId);
      },
    };
    const d1 = {
      ...deps(),
      ...recordingRespond(async () => {
        await store.replaceMentions(own.id, [{ label: 'x', relationship: '', context: 'notes', valence: -1, link: { kind: 'linked', personId: 'id-1' } }]);
        expect(await store.markWeekIfUnchanged(own.id, await store.weekRevision(own.id), 'extracted')).toBe(true);
        return answer();
      }),
    };
    const first = await weeklyEpisode(racing, '2026-09-14', d1);
    expect(first.source).toBe('written');
    const d2 = deps();
    const again = await weeklyEpisode(store, '2026-09-14', d2);
    expect(again.source).toBe('written');
    expect(d2.calls).toHaveLength(1);
    await store.close();
  });

  it('refuses a week the store has not extracted, a pending one included', async () => {
    const store = await seeded();
    await expect(weeklyEpisode(store, '2026-10-05', deps())).rejects.toThrow(/no extracted week/);
    await store.upsertWeek('2026-09-21');
    const d = deps();
    await expect(weeklyEpisode(store, '2026-09-21', d)).rejects.toThrow(/no extracted week/);
    expect(d.calls).toHaveLength(0);
    await store.close();
  });

  it('compares against the calendar week before, not the previous stored row', async () => {
    const store = await seeded();
    const [theo] = await store.listPeople();
    const w3 = await store.upsertWeek('2026-09-28');
    await store.addMentions(w3.id, [{ label: 'x', relationship: '', context: 'notes', valence: 0.5, link: { kind: 'linked', personId: theo.id } }]);
    await store.markWeek(w3.id, 'extracted');
    const out = await weeklyEpisode(store, '2026-09-28', deps());
    expect(out.episode.text).toContain('1. Deadlift Spotter, back on the roster');
    await store.close();
  });

  it('does not ask the model when nobody in the cast has a nickname', async () => {
    const store = await seeded();
    const quiet = await store.addPerson({ knownAs: 'Rhea', kind: 'roster', nickname: null, firstName: 'Rhea', traits: [], aliases: [] });
    const w3 = await store.upsertWeek('2026-09-21');
    await store.addMentions(w3.id, [{ label: 'Rhea', relationship: '', context: 'notes', valence: 0, link: { kind: 'linked', personId: quiet.id } }]);
    await store.markWeek(w3.id, 'extracted');
    const d = deps();
    await expect(weeklyEpisode(store, '2026-09-21', d)).rejects.toThrow(EmptyCastError);
    expect(d.calls).toHaveLength(0);
    expect(await store.episodeForWeek(w3.id)).toBeNull();
    await store.close();
  });

  it('reports reading before the model phases', async () => {
    const store = await seeded();
    const phases: string[] = [];
    await weeklyEpisode(store, '2026-09-14', { ...deps(), onProgress: (p) => phases.push(p) });
    expect(phases).toEqual(['reading', 'choosingPath', 'writing:onDevice', 'done']);
    await store.close();
  });
});
