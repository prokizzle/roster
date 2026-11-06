// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from './migrations';
import { openRosterStore } from './roster-store';
import { nodeSqliteDriver } from './test/node-sqlite-driver';

describe('episodes in the store', () => {
  it('saves one episode per week, reads it back, replaces it, and wipes it', async () => {
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(2);
    const store = await openRosterStore(nodeSqliteDriver(), { now: () => '2026-11-03T00:00:00.000Z' });
    const week = await store.upsertWeek('2026-09-14');
    expect(await store.episodeForWeek(week.id)).toBeNull();
    await store.saveEpisode(week.id, { title: 'T', text: 'T\n\nBody', path: 'onDevice' });
    expect(await store.episodeForWeek(week.id)).toEqual({ weekId: week.id, title: 'T', text: 'T\n\nBody', path: 'onDevice', writtenAt: '2026-11-03T00:00:00.000Z' });
    await store.saveEpisode(week.id, { title: 'T2', text: 'again', path: 'privateCloudCompute' });
    expect((await store.episodeForWeek(week.id))?.path).toBe('privateCloudCompute');
    await store.wipe();
    expect(await store.episodeForWeek(week.id)).toBeNull();
    await store.close();
  });
});
