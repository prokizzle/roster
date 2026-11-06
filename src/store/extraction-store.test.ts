// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, migrate, SCHEMA_VERSION } from './migrations';
import { weeklyEpisode } from '../episode/weekly-episode';
import { recordingRespond } from '../episode/test/recording-respond';
import { loadSeedPack } from '../seed';
import { openRosterStore } from './roster-store';
import { nodeSqliteDriver } from './test/node-sqlite-driver';

let seq = 0;
const ids = () => `id-${++seq}`;
const freshStore = () => openRosterStore(nodeSqliteDriver(), { newId: ids });

describe('re-extraction support in the store (goodparts-vj8u)', () => {
  it('is schema version 7', () => {
    expect(SCHEMA_VERSION).toBe(7);
    expect(MIGRATIONS).toHaveLength(7);
  });

  it('bumps a week’s revision on every note change', async () => {
    const store = await freshStore();
    const week = await store.upsertWeek('2026-11-02');
    expect(await store.weekRevision(week.id)).toBe(0);
    const note = await store.addNote(week.id, '2026-11-03', 'Coffee with Spotter.');
    await store.updateNote(note.id, 'Coffee with Spotter, again.');
    await store.removeNote(note.id);
    expect(await store.weekRevision(week.id)).toBe(3);
  });

  it('marks a week only when its notes have not changed since the revision was read', async () => {
    const store = await freshStore();
    const week = await store.upsertWeek('2026-11-02');
    await store.addNote(week.id, '2026-11-03', 'Gym.');
    const seen = await store.weekRevision(week.id);
    await store.addNote(week.id, '2026-11-04', 'Gym again.');
    expect(await store.markWeekIfUnchanged(week.id, seen, 'extracted')).toBe(false);
    expect((await store.listWeeks())[0].status).toBe('pending');
    const now = await store.weekRevision(week.id);
    expect(await store.markWeekIfUnchanged(week.id, now, 'extracted')).toBe(true);
    const [marked] = await store.listWeeks();
    expect(marked.status).toBe('extracted');
    expect(marked.extractedAt).not.toBeNull();
  });

  it('remembers why a week failed until its notes change (goodparts-b7nw)', async () => {
    const store = await freshStore();
    const week = await store.upsertWeek('2026-11-02');
    await store.addNote(week.id, '2026-11-03', 'Gym.');
    expect((await store.listWeeks())[0].failureReason).toBeNull();
    expect(await store.markWeekIfUnchanged(week.id, await store.weekRevision(week.id), 'failed', 'tooLong')).toBe(true);
    expect((await store.listWeeks())[0]).toMatchObject({ status: 'failed', failureReason: 'tooLong' });
    // A reopened week has no failure: its notes are not the notes that failed.
    await store.addNote(week.id, '2026-11-04', 'Gym again.');
    expect((await store.listWeeks())[0]).toMatchObject({ status: 'pending', failureReason: null });
    // Marked extracted or failed for another reason, the old reason does not linger.
    const revision = await store.weekRevision(week.id);
    await store.markWeekIfUnchanged(week.id, revision, 'failed', 'model');
    expect((await store.listWeeks())[0].failureReason).toBe('model');
    await store.markWeekIfUnchanged(week.id, revision, 'extracted');
    expect((await store.listWeeks())[0].failureReason).toBeNull();
  });

  it('replaces a week’s mentions instead of adding to them', async () => {
    const store = await freshStore();
    const week = await store.upsertWeek('2026-11-02');
    const other = await store.upsertWeek('2026-10-26');
    const mention = (label: string) => ({ label, relationship: '', context: `about ${label}`, valence: null, link: { kind: 'new' as const } });
    await store.addMentions(week.id, [mention('Rhea'), mention('Theo')]);
    await store.addMentions(other.id, [mention('Devon')]);
    await store.replaceMentions(week.id, [mention('Rhea')]);
    expect((await store.mentionsForWeek(week.id)).map((m) => m.label)).toEqual(['Rhea']);
    expect((await store.mentionsForWeek(other.id)).map((m) => m.label)).toEqual(['Devon']);
  });

  it('upgrades a populated version 6 store: a week failed before the upgrade has no remembered reason (goodparts-b7nw)', async () => {
    const driver = nodeSqliteDriver();
    await migrate(driver, MIGRATIONS.slice(0, 6));
    const t = '2026-11-06T00:00:00Z';
    const v6 = [
      `INSERT INTO people (id, kind, known_as, nickname, first_name, traits, created_at, updated_at, picked_at, archived_at) VALUES ('p1', 'roster', 'Theo from the gym', 'Deadlift Spotter', 'Theo', '["calm"]', '${t}', '${t}', NULL, NULL)`,
      `INSERT INTO weeks (id, starts_on, status, extracted_at, created_at, revision) VALUES ('w1', '2026-10-26', 'extracted', '${t}', '${t}', 1)`,
      `INSERT INTO weeks (id, starts_on, status, extracted_at, created_at, revision) VALUES ('w2', '2026-11-02', 'failed', NULL, '${t}', 1)`,
      `INSERT INTO notes (id, week_id, written_on, text, created_at, updated_at) VALUES ('n1', 'w1', '2026-10-27', 'Gym with Theo.', '${t}', '${t}')`,
      `INSERT INTO notes (id, week_id, written_on, text, created_at, updated_at) VALUES ('n2', 'w2', '2026-11-03', 'A very long week.', '${t}', '${t}')`,
      `INSERT INTO mentions (id, week_id, person_id, label, relationship, context, valence, link_state, candidate_ids, created_at) VALUES ('m1', 'w1', 'p1', 'Theo', '', 'gym', 0.4, 'linked', '[]', '${t}')`,
      `INSERT INTO episodes (week_id, title, text, path, written_at) VALUES ('w1', 'Spot Me', 'Episode one.', 'onDevice', '${t}')`,
      `INSERT INTO episode_inputs (week_id, input_week_id, revision) VALUES ('w1', 'w1', 1)`,
    ];
    for (const sql of v6) await driver.run(sql, []);
    // The note inserts reopened both weeks (the v4 triggers); put them back to how they looked.
    await driver.run(`UPDATE weeks SET status = 'extracted', extracted_at = ?, revision = 1 WHERE id = 'w1'`, [t]);
    await driver.run(`UPDATE weeks SET status = 'failed', revision = 1 WHERE id = 'w2'`, []);

    const store = await openRosterStore(driver, { newId: ids });
    const [{ user_version }] = await driver.all<{ user_version: number }>('PRAGMA user_version');
    expect(user_version).toBe(SCHEMA_VERSION);
    expect(user_version).toBe(7);
    expect(await store.listWeeks()).toEqual([
      { id: 'w1', startsOn: '2026-10-26', status: 'extracted', extractedAt: t, revision: 1, failureReason: null },
      { id: 'w2', startsOn: '2026-11-02', status: 'failed', extractedAt: null, revision: 1, failureReason: null },
    ]);
    expect((await store.listPeople()).map((p) => p.id)).toEqual(['p1']);
    expect((await store.notesForWeek('w2')).map((n) => n.text)).toEqual(['A very long week.']);
    expect((await store.mentionsForWeek('w1')).map((m) => m.id)).toEqual(['m1']);
    expect(await store.episodeForWeek('w1')).toMatchObject({ title: 'Spot Me', inputs: [{ weekId: 'w1', revision: 1 }] });
  });

  it('upgrades a populated version 5 store, loses nothing, and rewrites its episodes once (goodparts-4uq0)', async () => {
    const driver = nodeSqliteDriver();
    await migrate(driver, MIGRATIONS.slice(0, 5));
    const t = '2026-11-05T00:00:00Z';
    const v5 = [
      `INSERT INTO people (id, kind, known_as, nickname, first_name, traits, created_at, updated_at, picked_at, archived_at) VALUES ('p1', 'roster', 'Theo from the gym', 'Deadlift Spotter', 'Theo', '["calm"]', '${t}', '${t}', '${t}', NULL)`,
      `INSERT INTO people (id, kind, known_as, nickname, first_name, traits, created_at, updated_at, picked_at, archived_at) VALUES ('p2', 'roster', 'Marcus the ER nurse', 'Night Shift', 'Marcus', '[]', '${t}', '${t}', NULL, '${t}')`,
      `INSERT INTO weeks (id, starts_on, status, extracted_at, created_at, revision) VALUES ('w1', '2026-10-26', 'extracted', '${t}', '${t}', 2)`,
      `INSERT INTO weeks (id, starts_on, status, extracted_at, created_at, revision) VALUES ('w2', '2026-11-02', 'extracted', '${t}', '${t}', 1)`,
      `INSERT INTO notes (id, week_id, written_on, text, created_at, updated_at) VALUES ('n1', 'w1', '2026-10-27', 'Gym with Theo.', '${t}', '${t}')`,
      `INSERT INTO notes (id, week_id, written_on, text, created_at, updated_at) VALUES ('n2', 'w2', '2026-11-03', 'Marcus texted.', '${t}', '${t}')`,
      `INSERT INTO mentions (id, week_id, person_id, label, relationship, context, valence, link_state, candidate_ids, created_at) VALUES ('m1', 'w1', 'p1', 'Theo', '', 'gym', 0.4, 'linked', '[]', '${t}')`,
      `INSERT INTO mentions (id, week_id, person_id, label, relationship, context, valence, link_state, candidate_ids, created_at) VALUES ('m2', 'w2', 'p2', 'Marcus', '', 'texts', -0.5, 'linked', '[]', '${t}')`,
      `INSERT INTO mentions (id, week_id, person_id, label, relationship, context, valence, link_state, candidate_ids, created_at) VALUES ('m3', 'w2', 'p1', 'Theo', '', 'gym', 0.5, 'linked', '[]', '${t}')`,
      `INSERT INTO episodes (week_id, title, text, path, written_at) VALUES ('w1', 'Spot Me', 'Episode one.', 'onDevice', '${t}')`,
      `INSERT INTO episodes (week_id, title, text, path, written_at) VALUES ('w2', 'Night Moves', 'Episode two.', 'privateCloudCompute', '${t}')`,
    ];
    for (const sql of v5) await driver.run(sql, []);
    // The note inserts reopened both weeks (the v4 triggers); put them back to how extracted weeks look.
    await driver.run(`UPDATE weeks SET status = 'extracted', extracted_at = ?, revision = 2 WHERE id = 'w1'`, [t]);
    await driver.run(`UPDATE weeks SET status = 'extracted', extracted_at = ?, revision = 1 WHERE id = 'w2'`, [t]);

    const store = await openRosterStore(driver, { newId: ids });
    const [{ user_version }] = await driver.all<{ user_version: number }>('PRAGMA user_version');
    expect(user_version).toBe(SCHEMA_VERSION);
    expect(user_version).toBe(7);
    expect((await store.listPeople()).map((p) => [p.id, p.nickname, p.pickedAt, p.archivedAt]).sort()).toEqual([
      ['p1', 'Deadlift Spotter', t, null],
      ['p2', 'Night Shift', null, t],
    ]);
    expect((await store.listWeeks()).map((w) => [w.id, w.status]).sort()).toEqual([
      ['w1', 'extracted'],
      ['w2', 'extracted'],
    ]);
    expect(await store.weekRevision('w1')).toBe(2);
    expect(await store.weekRevision('w2')).toBe(1);
    expect((await store.notesForWeek('w2')).map((n) => n.text)).toEqual(['Marcus texted.']);
    expect((await store.mentionsForWeek('w2')).map((m) => m.id)).toEqual(['m2', 'm3']);
    // Both episodes survive with no recorded inputs, which reads as stale.
    expect(await store.episodeForWeek('w1')).toMatchObject({ title: 'Spot Me', text: 'Episode one.', path: 'onDevice', inputs: [] });
    expect(await store.episodeForWeek('w2')).toMatchObject({ title: 'Night Moves', text: 'Episode two.', path: 'privateCloudCompute', inputs: [] });

    // The first read after the upgrade rewrites the episode and records what it read; the next reuses it.
    const answer = async () => {
      const json = { title: 'Spotter Season', episode: 'Theo moved up. You noticed.' };
      return { content: JSON.stringify(json), json, inputTokens: 1, outputTokens: 1, seconds: 1 };
    };
    const deps = () => ({
      pack: loadSeedPack(),
      ...recordingRespond(answer),
      availability: async () => ({ status: 'unavailable', reason: 'entitlementMissing' }) as const,
      quotaUsage: async () => ({ status: 'entitlementMissing' }) as const,
    });
    const first = await weeklyEpisode(store, '2026-11-02', deps());
    expect(first.source).toBe('written');
    expect(first.episode.text).not.toBe('Episode two.');
    expect(first.episode.inputs).toEqual([
      { weekId: 'w1', revision: 2 },
      { weekId: 'w2', revision: 1 },
    ]);
    const d = deps();
    expect((await weeklyEpisode(store, '2026-11-02', d)).source).toBe('stored');
    expect(d.calls).toHaveLength(0);
    // The older week's episode is untouched until it is read.
    expect(await store.episodeForWeek('w1')).toMatchObject({ text: 'Episode one.', inputs: [] });
    await store.close();
  });

  it('upgrades a populated version 3 store (TestFlight build 12) and loses nothing', async () => {
    const driver = nodeSqliteDriver();
    await migrate(driver, MIGRATIONS.slice(0, 3));
    const t = '2026-10-27T00:00:00Z';
    const v3 = [
      `INSERT INTO people (id, kind, known_as, nickname, first_name, traits, created_at, updated_at) VALUES ('p1', 'roster', 'Theo from the gym', 'Deadlift Spotter', 'Theo', '["calm"]', '${t}', '${t}')`,
      `INSERT INTO people (id, kind, known_as, nickname, first_name, traits, created_at, updated_at) VALUES ('p2', 'friend', 'Rhea', NULL, 'Rhea', '[]', '${t}', '${t}')`,
      `INSERT INTO aliases (person_id, alias) VALUES ('p1', 'gym Theo')`,
      `INSERT INTO weeks (id, starts_on, status, extracted_at, created_at) VALUES ('w1', '2026-10-26', 'extracted', '${t}', '${t}')`,
      `INSERT INTO weeks (id, starts_on, status, extracted_at, created_at) VALUES ('w2', '2026-11-02', 'pending', NULL, '${t}')`,
      `INSERT INTO notes (id, week_id, written_on, text, created_at, updated_at) VALUES ('n1', 'w1', '2026-10-27', 'Gym with Theo.', '${t}', '${t}')`,
      `INSERT INTO notes (id, week_id, written_on, text, created_at, updated_at) VALUES ('n2', 'w2', '2026-11-03', 'Rhea texted.', '${t}', '${t}')`,
      `INSERT INTO mentions (id, week_id, person_id, label, relationship, context, valence, link_state, candidate_ids, created_at) VALUES ('m1', 'w1', 'p1', 'Theo', '', 'gym', 0.4, 'linked', '[]', '${t}')`,
      `INSERT INTO mentions (id, week_id, person_id, label, relationship, context, valence, link_state, candidate_ids, created_at) VALUES ('m2', 'w1', NULL, 'Sam', '', 'work', NULL, 'ambiguous', '["p1","p2"]', '${t}')`,
      `INSERT INTO episodes (week_id, title, text, path, written_at) VALUES ('w1', 'Spot Me', 'Episode text.', 'onDevice', '${t}')`,
    ];
    for (const sql of v3) await driver.run(sql, []);
    // The note inserts reopened w1 (the v3 trigger); put it back to how an extracted week looks.
    await driver.run(`UPDATE weeks SET status = 'extracted', extracted_at = ? WHERE id = 'w1'`, [t]);

    const store = await openRosterStore(driver, { newId: ids });
    const [{ user_version }] = await driver.all<{ user_version: number }>('PRAGMA user_version');
    expect(user_version).toBe(SCHEMA_VERSION);
    expect(await store.listWeeks()).toEqual(
      expect.arrayContaining([
        { id: 'w1', startsOn: '2026-10-26', status: 'extracted', extractedAt: t, revision: 0, failureReason: null },
        { id: 'w2', startsOn: '2026-11-02', status: 'pending', extractedAt: null, revision: 0, failureReason: null },
      ]),
    );
    expect(await store.weekRevision('w1')).toBe(0);
    const people = await store.listPeople();
    expect(people.map((p) => [p.id, p.knownAs, p.nickname, p.traits, p.aliases]).sort()).toEqual([
      ['p1', 'Theo from the gym', 'Deadlift Spotter', ['calm'], ['gym Theo']],
      ['p2', 'Rhea', null, [], []],
    ]);
    // Migration 5 (goodparts-xc4g): nobody is picked or archived after the upgrade.
    expect(people.every((p) => p.pickedAt === null && p.archivedAt === null)).toBe(true);
    expect((await store.notesForWeek('w1')).map((n) => n.text)).toEqual(['Gym with Theo.']);
    expect((await store.notesForWeek('w2')).map((n) => n.text)).toEqual(['Rhea texted.']);
    expect((await store.mentionsForWeek('w1')).map((m) => [m.id, m.personId, m.link])).toEqual([
      ['m1', 'p1', { kind: 'linked', personId: 'p1' }],
      ['m2', null, { kind: 'ambiguous', candidateIds: ['p1', 'p2'] }],
    ]);
    expect(await store.episodeForWeek('w1')).toMatchObject({ title: 'Spot Me', text: 'Episode text.', path: 'onDevice', inputs: [] });
    // The rewritten triggers still reopen the week, and now bump its revision.
    await store.addNote('w1', '2026-10-28', 'Theo again.');
    expect(await store.weekRevision('w1')).toBe(1);
    expect((await store.listWeeks()).find((w) => w.id === 'w1')?.status).toBe('pending');
  });

  it('migrates a version 3 store: existing weeks start at revision 0 and the triggers bump it', async () => {
    const driver = nodeSqliteDriver();
    await migrate(driver, MIGRATIONS.slice(0, 3));
    await driver.run("INSERT INTO weeks (id, starts_on, status, extracted_at, created_at) VALUES ('w3', '2026-10-26', 'extracted', '2026-10-27T00:00:00Z', '2026-10-26T00:00:00Z')");
    const store = await openRosterStore(driver, { newId: ids });
    expect(await store.weekRevision('w3')).toBe(0);
    await store.addNote('w3', '2026-10-27', 'Late note.');
    expect(await store.weekRevision('w3')).toBe(1);
    expect((await store.listWeeks())[0].status).toBe('pending');
  });
});
