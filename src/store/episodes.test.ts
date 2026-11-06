// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { episodeInputsChanged } from '../episode/episode-inputs';
import type { SqlDriver } from './driver';
import { SCHEMA_VERSION } from './migrations';
import { openRosterStore } from './roster-store';
import { nodeSqliteDriver } from './test/node-sqlite-driver';

describe('episodes in the store', () => {
  it('keeps the revisions of every week an episode read, in week order, and drops them with the episode (goodparts-4uq0)', async () => {
    const store = await openRosterStore(nodeSqliteDriver(), { now: () => '2026-11-03T00:00:00.000Z' });
    const earlier = await store.upsertWeek('2026-09-07');
    const week = await store.upsertWeek('2026-09-14');
    await store.saveEpisode(week.id, { title: 'T', text: 'T\n\nBody', path: 'onDevice', inputs: [{ weekId: week.id, revision: 2 }, { weekId: earlier.id, revision: 1 }] });
    expect((await store.episodeForWeek(week.id))?.inputs).toEqual([{ weekId: earlier.id, revision: 1 }, { weekId: week.id, revision: 2 }]);
    await store.deleteEpisode(week.id);
    await store.saveEpisode(week.id, { title: 'T', text: 'T\n\nBody', path: 'onDevice', inputs: [] });
    expect((await store.episodeForWeek(week.id))?.inputs).toEqual([]);
    await store.close();
  });

  it('saves one episode per week, reads it back, replaces it, and wipes it', async () => {
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(2);
    const store = await openRosterStore(nodeSqliteDriver(), { now: () => '2026-11-03T00:00:00.000Z' });
    const week = await store.upsertWeek('2026-09-14');
    expect(await store.episodeForWeek(week.id)).toBeNull();
    await store.saveEpisode(week.id, { title: 'T', text: 'T\n\nBody', path: 'onDevice', inputs: [{ weekId: week.id, revision: 0 }] });
    expect(await store.episodeForWeek(week.id)).toEqual({ weekId: week.id, title: 'T', text: 'T\n\nBody', path: 'onDevice', writtenAt: '2026-11-03T00:00:00.000Z', inputs: [{ weekId: week.id, revision: 0 }] });
    await store.saveEpisode(week.id, { title: 'T2', text: 'again', path: 'privateCloudCompute', inputs: [] });
    expect((await store.episodeForWeek(week.id))?.path).toBe('privateCloudCompute');
    expect((await store.episodeForWeek(week.id))?.inputs).toEqual([]);
    await store.wipe();
    expect(await store.episodeForWeek(week.id)).toBeNull();
    await store.close();
  });

  /** The real driver, with one statement made to throw once: a save cut short at that point. */
  const failingOnce = (sqlPrefix: string, nth = 1): SqlDriver => {
    const inner = nodeSqliteDriver();
    let seen = 0;
    return {
      ...inner,
      async run(sql, params) {
        if (sql.startsWith(sqlPrefix) && ++seen === nth) throw new Error(`cut short at ${sqlPrefix}`);
        return inner.run(sql, params);
      },
    };
  };
  const t = '2026-11-03T00:00:00.000Z';
  const current = (own: string, earlier: string) => [
    { weekId: own, revision: 0, extractedAt: t },
    { weekId: earlier, revision: 0, extractedAt: t },
  ];

  it('reads as stale when a rewrite is cut short before the episode row is replaced (goodparts-4uq0)', async () => {
    const store = await openRosterStore(failingOnce('INSERT INTO episodes', 2), { now: () => t });
    const earlier = await store.upsertWeek('2026-09-07');
    const week = await store.upsertWeek('2026-09-14');
    const inputs = [{ weekId: week.id, revision: 0 }, { weekId: earlier.id, revision: 0 }];
    await store.saveEpisode(week.id, { title: 'Old', text: 'Old text.', path: 'onDevice', inputs });
    await expect(store.saveEpisode(week.id, { title: 'New', text: 'New text.', path: 'onDevice', inputs })).rejects.toThrow('cut short');
    const stored = await store.episodeForWeek(week.id);
    expect(stored).toMatchObject({ text: 'Old text.', inputs: [] });
    expect(stored && episodeInputsChanged(stored, current(week.id, earlier.id))).toBe(true);
    await store.close();
  });

  it('reads as stale when a save is cut short with only some inputs written, the own week always missing (goodparts-4uq0)', async () => {
    const store = await openRosterStore(failingOnce('INSERT INTO episode_inputs', 2), { now: () => t });
    const earlier = await store.upsertWeek('2026-09-07');
    const week = await store.upsertWeek('2026-09-14');
    const inputs = [{ weekId: week.id, revision: 0 }, { weekId: earlier.id, revision: 0 }];
    await expect(store.saveEpisode(week.id, { title: 'T', text: 'Body.', path: 'onDevice', inputs })).rejects.toThrow('cut short');
    const stored = await store.episodeForWeek(week.id);
    expect(stored?.inputs).toEqual([{ weekId: earlier.id, revision: 0 }]);
    // Even if the earlier week dropped out of the inputs since, the own week alone never matches.
    expect(stored && episodeInputsChanged(stored, [{ weekId: week.id, revision: 0, extractedAt: t }])).toBe(true);
    expect(stored && episodeInputsChanged(stored, current(week.id, earlier.id))).toBe(true);
    await store.close();
  });
});
