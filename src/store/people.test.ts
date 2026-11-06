// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { NewPerson } from './roster-store';
import { openRosterStore } from './roster-store';
import { NICKNAME_MAX_CHARS, NicknameError, PersonMissingError, PickKindError } from './people';
import { nodeSqliteDriver } from './test/node-sqlite-driver';
import { scrubStoredNames } from '../episode/names';

let tick = 0;
const clock = () => {
  tick += 1;
  return `2026-11-05T00:${String(Math.floor(tick / 60) % 60).padStart(2, '0')}:${String(tick % 60).padStart(2, '0')}.000Z`;
};
let seq = 0;
const ids = () => `id-${++seq}`;
const freshStore = () => openRosterStore(nodeSqliteDriver(), { now: clock, newId: ids });

const person = (nickname: string | null, kind: NewPerson['kind'] = 'roster'): NewPerson => ({
  knownAs: `${nickname ?? 'someone'} label`,
  kind,
  nickname,
  firstName: null,
  traits: [],
  aliases: [],
});

const byId = async (store: Awaited<ReturnType<typeof freshStore>>, id: string) => (await store.listPeople()).find((p) => p.id === id);

describe('roster people: rename, pick and history (goodparts-xc4g)', () => {
  it('starts every person unpicked and unarchived', async () => {
    const store = await freshStore();
    const a = await store.addPerson(person('the spotter'));
    expect(a).toMatchObject({ pickedAt: null, archivedAt: null });
    expect(await byId(store, a.id)).toMatchObject({ pickedAt: null, archivedAt: null });
  });

  it('renames a nickname, trimmed, without keeping the old one as an alias', async () => {
    const store = await freshStore();
    const a = await store.addPerson(person('gym guy'));
    await store.renameNickname(a.id, '  the spotter  ');
    expect(await byId(store, a.id)).toMatchObject({ nickname: 'the spotter', aliases: [] });
  });

  it('rename then undo leaves a one-word nickname unmasked by the name scrubber', async () => {
    const store = await freshStore();
    const a = await store.addPerson({ ...person('Deadlift'), knownAs: 'the gym regular', firstName: 'Zorvath' });
    await store.renameNickname(a.id, 'Spotter');
    await store.restoreNickname(a.id, 'Deadlift');
    const people = await store.listPeople();
    expect(people[0]).toMatchObject({ nickname: 'Deadlift', aliases: [] });
    expect(scrubStoredNames('Deadlift and Zorvath.', people).text).toBe('Deadlift and Deadlift.');
  });

  it('refuses a name stored only in a label or alias when no first name is stored', async () => {
    const store = await freshStore();
    const a = await store.addPerson({ ...person('gym guy'), knownAs: 'Zorvath the climber' });
    const b = await store.addPerson({ ...person('the nurse'), knownAs: 'the nurse', aliases: ['Quelby from work'] });
    await expect(store.renameNickname(a.id, 'Zorvath')).rejects.toMatchObject({ reason: 'real-name' });
    await expect(store.renameNickname(a.id, 'quelby fan')).rejects.toMatchObject({ reason: 'real-name' });
    await store.renameNickname(b.id, 'Night Shift');
    expect(await byId(store, b.id)).toMatchObject({ nickname: 'Night Shift' });
  });

  it('refuses a stored first name, theirs or someone else’s, in any case', async () => {
    const store = await freshStore();
    const a = await store.addPerson({ ...person('gym guy'), firstName: 'Zorvath' });
    const b = await store.addPerson({ ...person('the nurse'), firstName: 'Quelby' });
    await expect(store.renameNickname(a.id, 'zorvath')).rejects.toMatchObject({ reason: 'real-name' });
    await expect(store.renameNickname(a.id, 'Quelby')).rejects.toMatchObject({ reason: 'real-name' });
    expect(await byId(store, a.id)).toMatchObject({ nickname: 'gym guy', aliases: [] });
    expect(await byId(store, b.id)).toMatchObject({ nickname: 'the nurse' });
  });

  it('refuses possessive, hyphenated, curly and multi-word name forms (goodparts-a81z)', async () => {
    const store = await freshStore();
    const a = await store.addPerson({ ...person('gym guy'), firstName: 'Zorvath' });
    await store.addPerson({ ...person('the bassist'), firstName: 'Quelby Ann' });
    for (const nickname of ["Zorvath's Fan", 'Zorvath’s Fan', 'zorvath-fan', 'Quelby Ann', 'Ann Arbor']) {
      await expect(store.renameNickname(a.id, nickname)).rejects.toMatchObject({ reason: 'real-name' });
    }
    expect(await byId(store, a.id)).toMatchObject({ nickname: 'gym guy' });
  });

  it('drops a stored episode showing a name-carrying nickname when that nickname is renamed (goodparts-a81z)', async () => {
    const store = await freshStore();
    const a = await store.addPerson({ ...person('Bo Knows'), knownAs: 'the pilot', firstName: 'bo' });
    const b = await store.addPerson({ ...person('Oat Milk'), knownAs: 'the barista' });
    const w1 = await store.upsertWeek('2026-09-07');
    const w2 = await store.upsertWeek('2026-09-14');
    await store.saveEpisode(w1.id, { title: 'Week', text: 'Week\n\n1. bo knows, new', path: 'onDevice', inputs: [{ weekId: w1.id, revision: w1.revision }] });
    await store.saveEpisode(w2.id, { title: 'Week', text: 'Week\n\n1. Oat Milk, new', path: 'onDevice', inputs: [{ weekId: w2.id, revision: w2.revision }] });
    await store.renameNickname(a.id, 'Chalk Bag');
    expect(await store.episodeForWeek(w1.id)).toBeNull();
    expect(await store.episodeForWeek(w2.id)).not.toBeNull();
    await store.renameNickname(b.id, 'Foam Art');
    expect(await store.episodeForWeek(w2.id)).not.toBeNull();
  });

  it('keeps an episode where the old nickname is only part of another word (goodparts-a81z)', async () => {
    const store = await freshStore();
    const a = await store.addPerson({ ...person('Bo'), knownAs: 'the pilot', firstName: 'Bo' });
    const w = await store.upsertWeek('2026-09-07');
    await store.saveEpisode(w.id, { title: 'Nobody Moved', text: 'Nobody Moved\n\n1. Oat Milk, new', path: 'onDevice', inputs: [{ weekId: w.id, revision: w.revision }] });
    await store.renameNickname(a.id, 'Chalk Bag');
    expect(await store.episodeForWeek(w.id)).not.toBeNull();
  });

  it('leaves the old nickname in place when dropping its episodes fails, so a retry still finds them', async () => {
    const base = nodeSqliteDriver();
    let failDeletes = true;
    const driver = { ...base, run: (sql: string, params?: readonly (string | number | null)[]) => (failDeletes && sql.startsWith('DELETE FROM episodes') ? Promise.reject(new Error('disk')) : base.run(sql, params)) };
    const store = await openRosterStore(driver as typeof base, { now: clock, newId: ids });
    const a = await store.addPerson({ ...person('Bo Knows'), knownAs: 'the pilot', firstName: 'bo' });
    const w = await store.upsertWeek('2026-09-07');
    await store.saveEpisode(w.id, { title: 'Week', text: 'Week\n\n1. Bo Knows, new', path: 'onDevice', inputs: [{ weekId: w.id, revision: w.revision }] });
    await expect(store.renameNickname(a.id, 'Chalk Bag')).rejects.toThrow('disk');
    expect((await store.listPeople()).find((p) => p.id === a.id)?.nickname).toBe('Bo Knows');
    failDeletes = false;
    await store.renameNickname(a.id, 'Chalk Bag');
    expect(await store.episodeForWeek(w.id)).toBeNull();
  });

  it('names someone who had no nickname, with no alias added', async () => {
    const store = await freshStore();
    const a = await store.addPerson(person(null));
    await store.renameNickname(a.id, 'the nurse');
    expect(await byId(store, a.id)).toMatchObject({ nickname: 'the nurse', aliases: [] });
  });

  it('refuses an empty, too long or real-name-shaped nickname and leaves the old one', async () => {
    const store = await freshStore();
    const a = await store.addPerson(person('gym guy'));
    await expect(store.renameNickname(a.id, '   ')).rejects.toMatchObject({ name: 'NicknameError', reason: 'empty' });
    await expect(store.renameNickname(a.id, 'x'.repeat(NICKNAME_MAX_CHARS + 1))).rejects.toMatchObject({ reason: 'too-long' });
    await expect(store.renameNickname(a.id, 'Dr Zorvath')).rejects.toBeInstanceOf(NicknameError);
    expect(await byId(store, a.id)).toMatchObject({ nickname: 'gym guy', aliases: [] });
  });

  it('undoes a rename back to the old nickname, or to none', async () => {
    const store = await freshStore();
    const a = await store.addPerson(person('gym guy'));
    const b = await store.addPerson(person(null));
    await store.renameNickname(a.id, 'the spotter');
    await store.restoreNickname(a.id, 'gym guy');
    await store.renameNickname(b.id, 'the nurse');
    await store.restoreNickname(b.id, null);
    expect(await byId(store, a.id)).toMatchObject({ nickname: 'gym guy' });
    expect(await byId(store, b.id)).toMatchObject({ nickname: null, aliases: [] });
    await expect(store.restoreNickname('nobody', null)).rejects.toBeInstanceOf(PersonMissingError);
  });

  it('raises PersonMissingError for a person who is gone', async () => {
    const store = await freshStore();
    await expect(store.renameNickname('nobody', 'the nurse')).rejects.toBeInstanceOf(PersonMissingError);
    await expect(store.pickPerson('nobody')).rejects.toBeInstanceOf(PersonMissingError);
  });

  it('picks one roster person and archives the other roster people, not friends or family', async () => {
    const store = await freshStore();
    const a = await store.addPerson(person('the spotter'));
    const b = await store.addPerson(person('the nurse'));
    const mom = await store.addPerson(person('mom', 'family'));
    await store.pickPerson(a.id);
    const [pa, pb, pm] = [await byId(store, a.id), await byId(store, b.id), await byId(store, mom.id)];
    expect(pa?.pickedAt).not.toBeNull();
    expect(pa?.archivedAt).toBeNull();
    expect(pb?.archivedAt).not.toBeNull();
    expect(pm).toMatchObject({ pickedAt: null, archivedAt: null });
  });

  it('refuses to pick a friend or family member', async () => {
    const store = await freshStore();
    const mom = await store.addPerson(person('mom', 'family'));
    await expect(store.pickPerson(mom.id)).rejects.toBeInstanceOf(PickKindError);
    expect(await byId(store, mom.id)).toMatchObject({ pickedAt: null, archivedAt: null });
  });

  it('switching the pick moves it and archives the previous pick', async () => {
    const store = await freshStore();
    const a = await store.addPerson(person('the spotter'));
    const b = await store.addPerson(person('the nurse'));
    await store.pickPerson(a.id);
    await store.pickPerson(b.id);
    expect(await byId(store, a.id)).toMatchObject({ pickedAt: null });
    expect((await byId(store, a.id))?.archivedAt).not.toBeNull();
    expect(await byId(store, b.id)).toMatchObject({ archivedAt: null });
    expect((await byId(store, b.id))?.pickedAt).not.toBeNull();
  });

  it('unpick reopens the whole roster', async () => {
    const store = await freshStore();
    const a = await store.addPerson(person('the spotter'));
    const b = await store.addPerson(person('the nurse'));
    await store.pickPerson(a.id);
    await store.unpick();
    for (const id of [a.id, b.id]) expect(await byId(store, id)).toMatchObject({ pickedAt: null, archivedAt: null });
  });

  it('archived people keep their mentions, and listPeople still returns them for linking', async () => {
    const store = await freshStore();
    const a = await store.addPerson(person('the spotter'));
    const b = await store.addPerson(person('the nurse'));
    const w1 = await store.upsertWeek('2026-10-26');
    const w2 = await store.upsertWeek('2026-11-02');
    await store.addMentions(w2.id, [{ label: 'the nurse', relationship: 'date', context: 'Second date, tacos.', valence: 1, link: { kind: 'linked', personId: b.id } }]);
    await store.addMentions(w1.id, [{ label: 'the nurse', relationship: 'date', context: 'Met at the bar.', valence: null, link: { kind: 'linked', personId: b.id } }]);
    await store.pickPerson(a.id);
    expect((await store.listPeople()).map((p) => p.id)).toEqual([a.id, b.id]);
    const history = await store.historyFor(b.id);
    expect(history.map((h) => [h.weekStartsOn, h.context])).toEqual([
      ['2026-11-02', 'Second date, tacos.'],
      ['2026-10-26', 'Met at the bar.'],
    ]);
  });
});
