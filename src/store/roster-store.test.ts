// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrate, SCHEMA_VERSION } from './migrations';
import { openRosterStore, type RosterStore } from './roster-store';
import { nodeSqliteDriver } from './test/node-sqlite-driver';

let ids = 0;
const newId = () => `id-${++ids}`;
let store: RosterStore;

beforeEach(async () => {
  ids = 0;
  store = await openRosterStore(nodeSqliteDriver(), { newId, now: () => '2026-11-02T20:00:00.000Z' });
});
afterEach(() => store.close());

describe('migrate', () => {
  it('stamps the schema version and is idempotent', async () => {
    const driver = nodeSqliteDriver();
    await migrate(driver);
    await migrate(driver);
    const [{ user_version }] = await driver.all<{ user_version: number }>('PRAGMA user_version');
    expect(user_version).toBe(SCHEMA_VERSION);
    const tables = await driver.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
    expect(tables.map((t) => t.name)).toEqual(['aliases', 'episode_inputs', 'episodes', 'mentions', 'notes', 'people', 'weeks']);
    await driver.close();
  });

  it('rolls a failed step back with its version stamp, so the next open retries it cleanly', async () => {
    const driver = nodeSqliteDriver();
    await expect(migrate(driver, ['CREATE TABLE a (x); CREATE TABLE a (x);'])).rejects.toThrow();
    const [{ user_version }] = await driver.all<{ user_version: number }>('PRAGMA user_version');
    expect(user_version).toBe(0);
    expect(await driver.all("SELECT name FROM sqlite_master WHERE name = 'a'")).toEqual([]);
    await migrate(driver, ['CREATE TABLE a (x);']);
    expect(await driver.all<{ user_version: number }>('PRAGMA user_version')).toEqual([{ user_version: 1 }]);
    await driver.close();
  });
});

describe('people', () => {
  it('adds a person with aliases and lists them in insertion order', async () => {
    await store.addPerson({ knownAs: 'Marcus the ER nurse', kind: 'roster', nickname: 'Night Shift', firstName: 'Marcus', traits: ['calm'], aliases: ['the nurse'] });
    await store.addPerson({ knownAs: 'Mom', kind: 'family', nickname: null, firstName: null, traits: [], aliases: [] });
    const people = await store.listPeople();
    expect(people).toEqual([
      { id: 'id-1', knownAs: 'Marcus the ER nurse', kind: 'roster', nickname: 'Night Shift', firstName: 'Marcus', traits: ['calm'], aliases: ['the nurse'], pickedAt: null, archivedAt: null },
      { id: 'id-2', knownAs: 'Mom', kind: 'family', nickname: null, firstName: null, traits: [], aliases: [], pickedAt: null, archivedAt: null },
    ]);
  });

  it('adds an alias once and ignores a repeat', async () => {
    const p = await store.addPerson({ knownAs: 'Mom', kind: 'family', nickname: null, firstName: null, traits: [], aliases: [] });
    await store.addAlias(p.id, 'my mother');
    await store.addAlias(p.id, 'my mother');
    expect((await store.listPeople())[0].aliases).toEqual(['my mother']);
  });

  it('rejects an unknown kind at the database', async () => {
    await expect(
      store.addPerson({ knownAs: 'X', kind: 'lover' as never, nickname: null, firstName: null, traits: [], aliases: [] }),
    ).rejects.toThrow(/CHECK/);
  });
});

describe('weeks and mentions', () => {
  it('creates a week once when callers race at a week boundary (goodparts-4h8f)', async () => {
    const [a, b, c] = await Promise.all([store.upsertWeek('2026-11-09'), store.upsertWeek('2026-11-09'), store.upsertWeek('2026-11-09')]);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect((await store.listWeeks()).filter((w) => w.startsOn === '2026-11-09')).toHaveLength(1);
  });

  it('records a week once per start date and keeps its mentions', async () => {
    const p = await store.addPerson({ knownAs: 'Mom', kind: 'family', nickname: null, firstName: null, traits: [], aliases: [] });
    const week = await store.upsertWeek('2026-10-26');
    expect(await store.upsertWeek('2026-10-26')).toEqual(week);
    await store.addMentions(week.id, [
      { label: 'my mother', relationship: 'parent', context: 'called', valence: 0.5, link: { kind: 'linked', personId: p.id } },
      { label: 'the barista', relationship: '', context: 'laughed', valence: null, link: { kind: 'ambiguous', candidateIds: ['a', 'b'] } },
      { label: 'Rhea', relationship: 'coworker', context: 'lunch', valence: -1, link: { kind: 'new' } },
    ]);
    await store.markWeek(week.id, 'extracted');
    expect(await store.mentionsForWeek(week.id)).toEqual([
      { id: 'id-3', weekId: week.id, personId: p.id, label: 'my mother', relationship: 'parent', context: 'called', valence: 0.5, link: { kind: 'linked', personId: p.id } },
      { id: 'id-4', weekId: week.id, personId: null, label: 'the barista', relationship: '', context: 'laughed', valence: null, link: { kind: 'ambiguous', candidateIds: ['a', 'b'] } },
      { id: 'id-5', weekId: week.id, personId: null, label: 'Rhea', relationship: 'coworker', context: 'lunch', valence: -1, link: { kind: 'new' } },
    ]);
    expect(await store.listWeeks()).toEqual([{ id: week.id, startsOn: '2026-10-26', status: 'extracted', extractedAt: '2026-11-02T20:00:00.000Z', revision: 0, failureReason: null }]);
  });

  it('counts mentions per person across weeks', async () => {
    const p = await store.addPerson({ knownAs: 'Mom', kind: 'family', nickname: null, firstName: null, traits: [], aliases: [] });
    const w1 = await store.upsertWeek('2026-10-19');
    const w2 = await store.upsertWeek('2026-10-26');
    await store.addMentions(w1.id, [{ label: 'Mom', relationship: '', context: '', valence: null, link: { kind: 'linked', personId: p.id } }]);
    await store.addMentions(w2.id, [
      { label: 'Mom', relationship: '', context: '', valence: null, link: { kind: 'linked', personId: p.id } },
      { label: 'my mother', relationship: '', context: '', valence: null, link: { kind: 'linked', personId: p.id } },
    ]);
    expect(await store.mentionCounts()).toEqual([{ personId: p.id, mentions: 3, weeks: 2 }]);
  });

  it('deleting a person detaches its mentions instead of losing them', async () => {
    const p = await store.addPerson({ knownAs: 'Mom', kind: 'family', nickname: null, firstName: null, traits: [], aliases: ['ma'] });
    const w = await store.upsertWeek('2026-10-26');
    await store.addMentions(w.id, [{ label: 'Mom', relationship: '', context: '', valence: null, link: { kind: 'linked', personId: p.id } }]);
    await store.removePerson(p.id);
    expect(await store.listPeople()).toEqual([]);
    expect((await store.mentionsForWeek(w.id))[0].personId).toBeNull();
  });
});

describe('wipe', () => {
  it('empties every table, for delete-account', async () => {
    const p = await store.addPerson({ knownAs: 'Mom', kind: 'family', nickname: null, firstName: null, traits: [], aliases: ['ma'] });
    const w = await store.upsertWeek('2026-10-26');
    await store.addMentions(w.id, [{ label: 'Mom', relationship: '', context: '', valence: null, link: { kind: 'linked', personId: p.id } }]);
    await store.wipe();
    expect(await store.listPeople()).toEqual([]);
    expect(await store.listWeeks()).toEqual([]);
    expect(await store.mentionsForWeek(w.id)).toEqual([]);
  });
});
