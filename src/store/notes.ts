import type { SqlDriver } from './driver';

/** One note the person wrote, typed or dictated with the keyboard (goodparts-4h8f). */
export interface Note {
  id: string;
  weekId: string;
  /** The local calendar day it is about, YYYY-MM-DD. */
  writtenOn: string;
  text: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Longest note, in characters. The week's notes go to the on-device model in one prompt, whose
 * context is small; a cap per note keeps one paste from crowding out the rest of the week.
 */
export const NOTE_MAX_CHARS = 2000;

export class NoteTextError extends Error {
  constructor(readonly reason: 'empty' | 'tooLong') {
    super(reason === 'empty' ? 'A note needs some text.' : `A note can be at most ${NOTE_MAX_CHARS} characters.`);
    this.name = 'NoteTextError';
  }
}

/** What the person sees when an edit finds its note gone; the view keeps the text as a new note. */
export const NOTE_MISSING_MESSAGE = 'That note was deleted, so the change was not saved. Your text is still here to save as a new note.';

/** An edit to a note that is no longer there, e.g. deleted while a stale list was on screen. */
export class NoteMissingError extends Error {
  constructor() {
    super(NOTE_MISSING_MESSAGE);
    this.name = 'NoteMissingError';
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Trimmed text, or a NoteTextError. */
export function checkNoteText(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) throw new NoteTextError('empty');
  if (trimmed.length > NOTE_MAX_CHARS) throw new NoteTextError('tooLong');
  return trimmed;
}

/** A week's notes as one text for extractWeek: date line, then the note, blank line between. */
export function weekNotesText(notes: readonly Note[]): string {
  return notes.map((n) => `${n.writtenOn}\n${n.text}`).join('\n\n');
}

interface NoteRow {
  id: string;
  week_id: string;
  written_on: string;
  text: string;
  created_at: string;
  updated_at: string;
}

const toNote = (r: NoteRow): Note => ({ id: r.id, weekId: r.week_id, writtenOn: r.written_on, text: r.text, createdAt: r.created_at, updatedAt: r.updated_at });

/**
 * The notes table. Every change marks the note's week `pending` again: the week's extraction no
 * longer matches what the person wrote, so the next run (on save, on open or overnight) redoes it.
 * Triggers in the schema (migrations.ts) do that inside each statement here, so a note change and
 * its week's reopen never commit apart.
 */
export function noteQueries(driver: SqlDriver, now: () => string, newId: () => string) {
  return {
    async addNote(weekId: string, writtenOn: string, text: string): Promise<Note> {
      if (!ISO_DATE.test(writtenOn)) throw new Error(`writtenOn must be YYYY-MM-DD, got ${JSON.stringify(writtenOn)}`);
      const clean = checkNoteText(text);
      const id = newId();
      const stamp = now();
      await driver.run('INSERT INTO notes (id, week_id, written_on, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [id, weekId, writtenOn, clean, stamp, stamp]);
      return { id, weekId, writtenOn, text: clean, createdAt: stamp, updatedAt: stamp };
    },
    async updateNote(noteId: string, text: string): Promise<void> {
      const clean = checkNoteText(text);
      const changed = await driver.all<{ id: string }>('UPDATE notes SET text = ?, updated_at = ? WHERE id = ? RETURNING id', [clean, now(), noteId]);
      if (changed.length === 0) throw new NoteMissingError();
    },
    async removeNote(noteId: string): Promise<void> {
      await driver.run('DELETE FROM notes WHERE id = ?', [noteId]);
    },
    async notesForWeek(weekId: string): Promise<Note[]> {
      const rows = await driver.all<NoteRow>(
        'SELECT id, week_id, written_on, text, created_at, updated_at FROM notes WHERE week_id = ? ORDER BY written_on, created_at, rowid',
        [weekId],
      );
      return rows.map(toNote);
    },
  };
}
