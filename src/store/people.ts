import { type EpisodePerson, nicknameCarriesName, showsNickname } from '../episode/names';
import { looksLikeRealName } from '../seed/real-name';
import type { SqlDriver } from './driver';

/**
 * The roster screen's writes (goodparts-xc4g): renaming a nickname, and the pick. Picking is a
 * state the writer sets and undoes (wiki: "others archive, roster can reopen with history"): one
 * roster person is picked and every other roster person is archived, in a single statement, so
 * the pick and the archive never commit apart on the shared connection. Friends and family are
 * never picked or archived. Archiving hides nobody from linking: `listPeople` returns everyone,
 * so the nightly run keeps finding archived people instead of adding them again.
 */

export const NICKNAME_MAX_CHARS = 40;

export type NicknameProblem = 'empty' | 'too-long' | 'real-name';

export class NicknameError extends Error {
  constructor(readonly reason: NicknameProblem) {
    super(`nickname rejected: ${reason}`);
    this.name = 'NicknameError';
  }
}

export class PersonMissingError extends Error {
  constructor() {
    super('that person is no longer in the roster');
    this.name = 'PersonMissingError';
  }
}

/** Only someone on the roster can be picked; a friend or family member cannot. */
export class PickKindError extends Error {
  constructor() {
    super('only a roster person can be picked');
    this.name = 'PickKindError';
  }
}

/** The trimmed nickname, or a NicknameError. Screens show nicknames only, never a real name. */
export function checkNickname(nickname: string): string {
  const clean = nickname.trim().replace(/\s+/g, ' ');
  if (clean.length === 0) throw new NicknameError('empty');
  if (clean.length > NICKNAME_MAX_CHARS) throw new NicknameError('too-long');
  if (looksLikeRealName(clean) !== null) throw new NicknameError('real-name');
  return clean;
}

/** One mention of a person, with the week it came from, newest week first. */
export interface HistoryEntry {
  mentionId: string;
  weekStartsOn: string;
  relationship: string;
  context: string;
}

interface HistoryRow {
  id: string;
  starts_on: string;
  relationship: string;
  context: string;
}

interface NameSourceRow {
  id: string;
  known_as: string;
  nickname: string | null;
  first_name: string | null;
}

/** Everyone, as the name scrubber reads them: first name, label and the writer's aliases. */
async function nameSources(driver: SqlDriver): Promise<EpisodePerson[]> {
  const rows = await driver.all<NameSourceRow>('SELECT id, known_as, nickname, first_name FROM people');
  const aliases = await driver.all<{ person_id: string; alias: string }>('SELECT person_id, alias FROM aliases');
  return rows.map((r) => ({
    id: r.id,
    knownAs: r.known_as,
    nickname: r.nickname,
    firstName: r.first_name,
    aliases: aliases.filter((a) => a.person_id === r.id).map((a) => a.alias),
  }));
}

/** Deletes stored episodes whose title or text shows `nickname` as words of its own, in any casing. */
async function dropEpisodesShowing(driver: SqlDriver, nickname: string): Promise<void> {
  const rows = await driver.all<{ week_id: string; title: string; text: string }>('SELECT week_id, title, text FROM episodes');
  for (const r of rows) {
    if (showsNickname(r.title, nickname) || showsNickname(r.text, nickname)) await driver.run('DELETE FROM episodes WHERE week_id = ?', [r.week_id]);
  }
}

export function peopleQueries(driver: SqlDriver, now: () => string) {
  return {
    /**
     * Renames. The old nickname is not kept as an alias: aliases are the writer's own labels and
     * feed the name scrubber (`storedNameTerms`), which would then mask the nickname after an undo.
     */
    async renameNickname(personId: string, nickname: string): Promise<void> {
      const clean = checkNickname(nickname);
      const people = await nameSources(driver);
      if (!people.some((p) => p.id === personId)) throw new PersonMissingError();
      if (nicknameCarriesName(clean, people)) throw new NicknameError('real-name');
      const previous = people.find((p) => p.id === personId)?.nickname ?? null;
      // An episode that still shows a name-carrying nickname (one saved before goodparts-a81z) can no
      // longer be caught by the name check once that nickname is gone: drop it first, so a failure
      // leaves the nickname in place and a retry still finds the episode.
      if (previous !== null && nicknameCarriesName(previous, people)) await dropEpisodesShowing(driver, previous);
      const changed = await driver.all<{ id: string }>('UPDATE people SET nickname = ?, updated_at = ? WHERE id = ? RETURNING id', [clean, now(), personId]);
      if (changed.length === 0) throw new PersonMissingError();
    },

    /** Puts back the nickname a rename replaced (undo), unchecked. */
    async restoreNickname(personId: string, nickname: string | null): Promise<void> {
      const changed = await driver.all<{ id: string }>('UPDATE people SET nickname = ?, updated_at = ? WHERE id = ? RETURNING id', [nickname, now(), personId]);
      if (changed.length === 0) throw new PersonMissingError();
    },

    /** Picks a roster person and archives every other roster person; replaces an earlier pick. */
    async pickPerson(personId: string): Promise<void> {
      const [row] = await driver.all<{ kind: string }>('SELECT kind FROM people WHERE id = ?', [personId]);
      if (!row) throw new PersonMissingError();
      if (row.kind !== 'roster') throw new PickKindError();
      const stamp = now();
      const changed = await driver.all<{ id: string }>(
        `UPDATE people
            SET picked_at = CASE WHEN id = ?1 THEN ?2 ELSE NULL END,
                archived_at = CASE WHEN id = ?1 THEN NULL ELSE ?2 END
          WHERE kind = 'roster' AND EXISTS (SELECT 1 FROM people WHERE id = ?1 AND kind = 'roster')
          RETURNING id`,
        [personId, stamp],
      );
      if (!changed.some((c) => c.id === personId)) throw new PersonMissingError();
    },

    /** Undoes the pick: nobody is picked and the whole roster reopens, history intact. */
    async unpick(): Promise<void> {
      await driver.run("UPDATE people SET picked_at = NULL, archived_at = NULL WHERE kind = 'roster'");
    },

    /** Everything said about a person, newest week first. Mentions are never removed by a pick. */
    async historyFor(personId: string): Promise<HistoryEntry[]> {
      const rows = await driver.all<HistoryRow>(
        `SELECT m.id, w.starts_on, m.relationship, m.context
           FROM mentions m JOIN weeks w ON w.id = m.week_id
          WHERE m.person_id = ?
          ORDER BY w.starts_on DESC, m.rowid`,
        [personId],
      );
      return rows.map((r) => ({ mentionId: r.id, weekStartsOn: r.starts_on, relationship: r.relationship, context: r.context }));
    },
  };
}
