import type { LinkResult, RosterPerson } from '../extract/link';
import type { RosterKind } from '../extract/schema';
import type { SqlDriver } from './driver';
import { episodeQueries } from './episodes';
import { migrate } from './migrations';
import { type Note, noteQueries } from './notes';
import { type HistoryEntry, peopleQueries } from './people';
import { mentionWrites, revisionQueries } from './week-writes';

/** A roster person as stored: link.ts's view plus their traits. */
export interface StoredPerson extends RosterPerson {
  traits: string[];
  /** When they were picked (goodparts-xc4g); null when not picked. */
  pickedAt: string | null;
  /** When a pick of someone else archived them; null while on the open roster. */
  archivedAt: string | null;
}

export interface NewPerson {
  knownAs: string;
  kind: RosterKind;
  nickname: string | null;
  firstName: string | null;
  traits: readonly string[];
  aliases: readonly string[];
}

export type WeekStatus = 'pending' | 'extracted' | 'failed';

/**
 * Why a week failed: a guardrail or refusal, a week the model cannot hold even in pieces, or any
 * other model error. Stored with the failed mark (migration 7, goodparts-b7nw) so a later launch
 * knows which failures a retry can help.
 */
export type WeekFailureReason = 'blocked' | 'tooLong' | 'model';

export interface Week {
  id: string;
  /** ISO date of the week's first day. */
  startsOn: string;
  status: WeekStatus;
  extractedAt: string | null;
  /** Bumped by every note change (migration 4); read with the status in one row (goodparts-4uq0). */
  revision: number;
  /** Set while `status` is `failed`; `null` otherwise, and for a week that failed before migration 7. */
  failureReason: WeekFailureReason | null;
}

export interface NewMention {
  label: string;
  relationship: string;
  context: string;
  valence: number | null;
  link: LinkResult;
}

export interface Mention extends NewMention {
  id: string;
  weekId: string;
  personId: string | null;
}

export type EpisodePath = 'onDevice' | 'privateCloudCompute';
/** A week an episode read, at the note revision it read it (goodparts-4uq0). */
export interface EpisodeInput {
  weekId: string;
  revision: number;
}

export interface NewEpisode {
  title: string;
  /** The share text. */
  text: string;
  /** Every extracted week the episode was built from, its own week included. */
  inputs: readonly EpisodeInput[];
  path: EpisodePath;
}
export interface StoredEpisode extends NewEpisode {
  weekId: string;
  writtenAt: string;
}

export interface MentionCount {
  personId: string;
  mentions: number;
  weeks: number;
}

export interface RosterStore {
  listPeople(): Promise<StoredPerson[]>;
  addPerson(person: NewPerson): Promise<StoredPerson>;
  addAlias(personId: string, alias: string): Promise<void>;
  removePerson(personId: string): Promise<void>;
  upsertWeek(startsOn: string): Promise<Week>;
  markWeek(weekId: string, status: WeekStatus): Promise<void>;
  listWeeks(): Promise<Week[]>;
  addMentions(weekId: string, mentions: readonly NewMention[]): Promise<void>;
  /** Deletes the week's mentions, then adds these: a re-extraction replaces, never adds to, the last one. */
  replaceMentions(weekId: string, mentions: readonly NewMention[]): Promise<void>;
  /** Bumped by every note change in the week (goodparts-vj8u). */
  weekRevision(weekId: string): Promise<number>;
  /**
   * Sets the week's status only if no note changed since `revision` was read; true when the week
   * now has that status at that revision. A note saved mid-extraction keeps the week pending.
   * A `failed` mark stores why (goodparts-b7nw); any other mark clears the stored reason.
   */
  markWeekIfUnchanged(weekId: string, revision: number, status: WeekStatus, failureReason?: WeekFailureReason): Promise<boolean>;
  mentionsForWeek(weekId: string): Promise<Mention[]>;
  mentionCounts(): Promise<MentionCount[]>;
  /** Writes or replaces the week's episode. */
  saveEpisode(weekId: string, episode: NewEpisode): Promise<void>;
  episodeForWeek(weekId: string): Promise<StoredEpisode | null>;
  /** Removes the week's episode, if any: its last note was deleted, so its story goes too (goodparts-tyaw). */
  deleteEpisode(weekId: string): Promise<void>;
  /** Adds a note to a week (trimmed; NoteTextError when empty or too long) and reopens the week. */
  addNote(weekId: string, writtenOn: string, text: string): Promise<Note>;
  updateNote(noteId: string, text: string): Promise<void>;
  removeNote(noteId: string): Promise<void>;
  /** A week's notes by day, then by when they were written. */
  notesForWeek(weekId: string): Promise<Note[]>;
  /** Renames a nickname (NicknameError, PersonMissingError); the old one becomes an alias. */
  renameNickname(personId: string, nickname: string): Promise<void>;
  /** Undoes a rename: the previous nickname, or none, back as it was (PersonMissingError). */
  restoreNickname(personId: string, nickname: string | null): Promise<void>;
  /** Picks a roster person and archives the rest of the roster (PickKindError, PersonMissingError). */
  pickPerson(personId: string): Promise<void>;
  /** Undoes the pick: the whole roster reopens. */
  unpick(): Promise<void>;
  /** A person's mentions with their weeks, newest first. */
  historyFor(personId: string): Promise<HistoryEntry[]>;
  /** Empties every table. Delete-account calls this, then the driver's file removal. */
  wipe(): Promise<void>;
  close(): Promise<void>;
}

export interface StoreOptions {
  newId?: () => string;
  now?: () => string;
}

/** Fallback id: time plus randomness, enough for one phone's private store. */
const defaultId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

interface PersonRow {
  id: string;
  kind: RosterKind;
  known_as: string;
  nickname: string | null;
  first_name: string | null;
  traits: string;
  picked_at: string | null;
  archived_at: string | null;
}
interface AliasRow {
  person_id: string;
  alias: string;
}
interface WeekRow {
  id: string;
  starts_on: string;
  status: WeekStatus;
  extracted_at: string | null;
  revision: number;
  failure_reason: WeekFailureReason | null;
}

const WEEK_COLUMNS = 'id, starts_on, status, extracted_at, revision, failure_reason';

const toWeek = (w: WeekRow): Week => ({
  id: w.id,
  startsOn: w.starts_on,
  status: w.status,
  extractedAt: w.extracted_at,
  revision: w.revision,
  failureReason: w.status === 'failed' ? w.failure_reason : null,
});
interface MentionRow {
  id: string;
  week_id: string;
  person_id: string | null;
  label: string;
  relationship: string;
  context: string;
  valence: number | null;
  link_state: LinkResult['kind'];
  candidate_ids: string;
}

const parseStrings = (json: string): string[] => {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};

const linkOf = (row: MentionRow): LinkResult => {
  if (row.link_state === 'linked' && row.person_id) return { kind: 'linked', personId: row.person_id };
  if (row.link_state === 'ambiguous') return { kind: 'ambiguous', candidateIds: parseStrings(row.candidate_ids) };
  return { kind: 'new' };
};

/** Opens (and migrates) the store over `driver`. */
export async function openRosterStore(driver: SqlDriver, options: StoreOptions = {}): Promise<RosterStore> {
  const newId = options.newId ?? defaultId;
  const now = options.now ?? (() => new Date().toISOString());
  await migrate(driver);

  const listPeople = async (): Promise<StoredPerson[]> => {
    const rows = await driver.all<PersonRow>('SELECT id, kind, known_as, nickname, first_name, traits, picked_at, archived_at FROM people ORDER BY created_at, rowid');
    const aliases = await driver.all<AliasRow>('SELECT person_id, alias FROM aliases ORDER BY rowid');
    return rows.map((r) => ({
      id: r.id,
      knownAs: r.known_as,
      kind: r.kind,
      nickname: r.nickname,
      firstName: r.first_name,
      traits: parseStrings(r.traits),
      aliases: aliases.filter((a) => a.person_id === r.id).map((a) => a.alias),
      pickedAt: r.picked_at,
      archivedAt: r.archived_at,
    }));
  };

  const addAlias = async (personId: string, alias: string): Promise<void> => {
    await driver.run('INSERT OR IGNORE INTO aliases (person_id, alias) VALUES (?, ?)', [personId, alias]);
  };


  return {
    listPeople,
    async addPerson(person) {
      const id = newId();
      const stamp = now();
      await driver.run(
        'INSERT INTO people (id, kind, known_as, nickname, first_name, traits, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [id, person.kind, person.knownAs, person.nickname, person.firstName, JSON.stringify(person.traits), stamp, stamp],
      );
      for (const alias of person.aliases) await addAlias(id, alias);
      return { id, knownAs: person.knownAs, kind: person.kind, nickname: person.nickname, firstName: person.firstName, traits: [...person.traits], aliases: [...person.aliases], pickedAt: null, archivedAt: null };
    },
    addAlias,
    async removePerson(personId) {
      await driver.run('DELETE FROM people WHERE id = ?', [personId]);
    },
    // Insert-or-ignore, then read: callers can race at a week boundary (Notes' rollover check, its
    // foreground check and a save), and a select-then-insert would let the loser hit the UNIQUE
    // constraint on starts_on.
    async upsertWeek(startsOn) {
      const read = async () => {
        const [w] = await driver.all<WeekRow>(`SELECT ${WEEK_COLUMNS} FROM weeks WHERE starts_on = ?`, [startsOn]);
        return w ? toWeek(w) : null;
      };
      const existing = await read();
      if (existing) return existing;
      await driver.run(
        'INSERT INTO weeks (id, starts_on, status, extracted_at, created_at) VALUES (?, ?, ?, NULL, ?) ON CONFLICT(starts_on) DO NOTHING',
        [newId(), startsOn, 'pending', now()],
      );
      const created = await read();
      if (!created) throw new Error('week row missing after insert');
      return created;
    },
    async markWeek(weekId, status) {
      await driver.run('UPDATE weeks SET status = ?, extracted_at = ?, failure_reason = NULL WHERE id = ?', [status, status === 'extracted' ? now() : null, weekId]);
    },
    async listWeeks() {
      const rows = await driver.all<WeekRow>(`SELECT ${WEEK_COLUMNS} FROM weeks ORDER BY starts_on`);
      return rows.map(toWeek);
    },
    async mentionsForWeek(weekId) {
      const rows = await driver.all<MentionRow>(
        'SELECT id, week_id, person_id, label, relationship, context, valence, link_state, candidate_ids FROM mentions WHERE week_id = ? ORDER BY rowid',
        [weekId],
      );
      return rows.map((r) => ({
        id: r.id,
        weekId: r.week_id,
        personId: r.person_id,
        label: r.label,
        relationship: r.relationship,
        context: r.context,
        valence: r.valence,
        link: linkOf(r),
      }));
    },
    async mentionCounts() {
      return driver.all<MentionCount>(
        'SELECT person_id AS personId, COUNT(*) AS mentions, COUNT(DISTINCT week_id) AS weeks FROM mentions WHERE person_id IS NOT NULL GROUP BY person_id ORDER BY mentions DESC, personId',
      );
    },
    ...episodeQueries(driver, now),
    ...noteQueries(driver, now, newId),
    ...peopleQueries(driver, now),
    ...revisionQueries(driver, now),
    ...mentionWrites(driver, now, newId),
    async wipe() {
      await driver.exec('DELETE FROM notes; DELETE FROM episode_inputs; DELETE FROM episodes; DELETE FROM mentions; DELETE FROM aliases; DELETE FROM weeks; DELETE FROM people;');
    },
    close: () => driver.close(),
  };
}
