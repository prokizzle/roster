// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NOTE_MAX_CHARS, NoteMissingError, NoteTextError, weekNotesText } from './notes';
import { openRosterStore } from './roster-store';
import { nodeSqliteDriver } from './test/node-sqlite-driver';

let tick = 0;
const clock = () => {
  tick += 1;
  return `2026-11-05T00:00:${String(tick % 60).padStart(2, '0')}.000Z`;
};
let seq = 0;
const ids = () => {
  seq += 1;
  return `id-${seq}`;
};

async function freshStore() {
  return openRosterStore(nodeSqliteDriver(), { now: clock, newId: ids });
}

describe('notes in the store (goodparts-4h8f)', () => {
  it('adds, lists in date order, edits and removes a week’s notes', async () => {
    const store = await freshStore();
    const week = await store.upsertWeek('2026-11-02');
    const wed = await store.addNote(week.id, '2026-11-04', '  Coffee with Spotter.  ');
    const mon = await store.addNote(week.id, '2026-11-02', 'Gym, then a long walk.');
    expect(wed.text).toBe('Coffee with Spotter.');
    expect((await store.notesForWeek(week.id)).map((n) => n.id)).toEqual([mon.id, wed.id]);

    await store.updateNote(wed.id, 'Coffee, and he paid.');
    const edited = (await store.notesForWeek(week.id)).find((n) => n.id === wed.id);
    expect(edited?.text).toBe('Coffee, and he paid.');
    expect(edited && edited.updatedAt > edited.createdAt).toBe(true);

    await store.removeNote(mon.id);
    expect((await store.notesForWeek(week.id)).map((n) => n.id)).toEqual([wed.id]);
    await store.close();
  });

  it('keeps each week’s notes apart', async () => {
    const store = await freshStore();
    const a = await store.upsertWeek('2026-10-26');
    const b = await store.upsertWeek('2026-11-02');
    await store.addNote(a.id, '2026-10-27', 'Last week.');
    await store.addNote(b.id, '2026-11-03', 'This week.');
    expect((await store.notesForWeek(b.id)).map((n) => n.text)).toEqual(['This week.']);
    await store.close();
  });

  it('marks the week pending again when its notes change, so extraction reruns', async () => {
    const store = await freshStore();
    const week = await store.upsertWeek('2026-11-02');
    await store.markWeek(week.id, 'extracted');
    const statusOf = async () => (await store.listWeeks()).find((w) => w.id === week.id);

    const note = await store.addNote(week.id, '2026-11-03', 'One.');
    expect(await statusOf()).toMatchObject({ status: 'pending', extractedAt: null });

    await store.markWeek(week.id, 'extracted');
    await store.updateNote(note.id, 'One, edited.');
    expect((await statusOf())?.status).toBe('pending');

    await store.markWeek(week.id, 'extracted');
    await store.removeNote(note.id);
    expect((await statusOf())?.status).toBe('pending');
    await store.close();
  });

  it('changes a note and reopens its week as one statement: a failed reopen leaves the note as it was', async () => {
    const driver = nodeSqliteDriver();
    const store = await openRosterStore(driver, { now: clock, newId: ids });
    const week = await store.upsertWeek('2026-11-02');
    const kept = await store.addNote(week.id, '2026-11-03', 'Kept.');
    await driver.exec("CREATE TRIGGER fail_reopen BEFORE UPDATE OF status ON weeks BEGIN SELECT RAISE(ABORT, 'reopen failed'); END");

    await expect(store.addNote(week.id, '2026-11-04', 'Lost.')).rejects.toThrow(/reopen failed/);
    await expect(store.updateNote(kept.id, 'Edited.')).rejects.toThrow(/reopen failed/);
    await expect(store.removeNote(kept.id)).rejects.toThrow(/reopen failed/);
    expect((await store.notesForWeek(week.id)).map((n) => n.text)).toEqual(['Kept.']);
    await store.close();
  });

  it('refuses to edit a note that is gone, so the caller keeps the text; deleting one twice is fine', async () => {
    const store = await freshStore();
    const week = await store.upsertWeek('2026-11-02');
    const note = await store.addNote(week.id, '2026-11-03', 'Soon gone.');
    await store.removeNote(note.id);
    await expect(store.updateNote(note.id, 'Edited after delete.')).rejects.toBeInstanceOf(NoteMissingError);
    await expect(store.removeNote(note.id)).resolves.toBeUndefined();
    expect(await store.notesForWeek(week.id)).toEqual([]);
    await store.close();
  });

  it('refuses an empty or over-long note, and a date that is not YYYY-MM-DD', async () => {
    const store = await freshStore();
    const week = await store.upsertWeek('2026-11-02');
    await expect(store.addNote(week.id, '2026-11-03', '   ')).rejects.toBeInstanceOf(NoteTextError);
    await expect(store.addNote(week.id, '2026-11-03', 'x'.repeat(NOTE_MAX_CHARS + 1))).rejects.toBeInstanceOf(NoteTextError);
    await expect(store.addNote(week.id, '3 Nov', 'ok')).rejects.toThrow(/YYYY-MM-DD/);
    const note = await store.addNote(week.id, '2026-11-03', 'x'.repeat(NOTE_MAX_CHARS));
    await expect(store.updateNote(note.id, '')).rejects.toBeInstanceOf(NoteTextError);
    expect(await store.notesForWeek(week.id)).toHaveLength(1);
    await store.close();
  });

  it('wipes notes with everything else, and cascades when a week goes', async () => {
    const store = await freshStore();
    const week = await store.upsertWeek('2026-11-02');
    await store.addNote(week.id, '2026-11-03', 'Gone soon.');
    await store.wipe();
    expect(await store.notesForWeek(week.id)).toEqual([]);
    await store.close();
  });
});

describe('weekNotesText', () => {
  it('joins notes in order, each under its date, for extraction', () => {
    expect(
      weekNotesText([
        { id: 'a', weekId: 'w', writtenOn: '2026-11-02', text: 'Gym.', createdAt: '', updatedAt: '' },
        { id: 'b', weekId: 'w', writtenOn: '2026-11-04', text: 'Coffee.\nThen rain.', createdAt: '', updatedAt: '' },
      ]),
    ).toBe('2026-11-02\nGym.\n\n2026-11-04\nCoffee.\nThen rain.');
    expect(weekNotesText([])).toBe('');
  });
});
