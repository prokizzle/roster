import type { SqlDriver } from './driver';

/**
 * The local store's schema (goodparts-82q): the roster, the labels the writer has used for each
 * person, the weeks extraction has seen, and every mention with how it was linked. Versioned by
 * `PRAGMA user_version`; a new version appends a step, never edits an old one. Nothing here is
 * synced anywhere: the wiki locks first names and notes to the phone.
 */
export const SCHEMA_VERSION = 7;

export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE people (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('roster', 'friend', 'family', 'other')),
    known_as TEXT NOT NULL,
    nickname TEXT,
    first_name TEXT,
    traits TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE aliases (
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    alias TEXT NOT NULL,
    PRIMARY KEY (person_id, alias)
  );
  CREATE TABLE weeks (
    id TEXT PRIMARY KEY,
    starts_on TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK (status IN ('pending', 'extracted', 'failed')),
    extracted_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE mentions (
    id TEXT PRIMARY KEY,
    week_id TEXT NOT NULL REFERENCES weeks(id) ON DELETE CASCADE,
    person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
    label TEXT NOT NULL,
    relationship TEXT NOT NULL DEFAULT '',
    context TEXT NOT NULL DEFAULT '',
    valence REAL,
    link_state TEXT NOT NULL CHECK (link_state IN ('linked', 'ambiguous', 'new')),
    candidate_ids TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );
  CREATE INDEX mentions_week ON mentions(week_id);
  CREATE INDEX mentions_person ON mentions(person_id);
  `,
  // goodparts-0pp: the written episode per week, so opening the app shows it without a rewrite.
  `
  CREATE TABLE episodes (
    week_id TEXT PRIMARY KEY REFERENCES weeks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    path TEXT NOT NULL CHECK (path IN ('onDevice', 'privateCloudCompute')),
    written_at TEXT NOT NULL
  );
  `,
  // goodparts-4h8f: the notes the person writes, typed or dictated, each dated to a day of its week.
  `
  CREATE TABLE notes (
    id TEXT PRIMARY KEY,
    week_id TEXT NOT NULL REFERENCES weeks(id) ON DELETE CASCADE,
    written_on TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX notes_week ON notes(week_id, written_on);
  -- A note change sets its week back to pending in the same statement, so the change and the
  -- reopen commit or fail together, with no transaction on the shared connection.
  CREATE TRIGGER notes_reopen_on_insert AFTER INSERT ON notes BEGIN
    UPDATE weeks SET status = 'pending', extracted_at = NULL WHERE id = NEW.week_id;
  END;
  CREATE TRIGGER notes_reopen_on_update AFTER UPDATE OF text ON notes BEGIN
    UPDATE weeks SET status = 'pending', extracted_at = NULL WHERE id = NEW.week_id;
  END;
  CREATE TRIGGER notes_reopen_on_delete AFTER DELETE ON notes BEGIN
    UPDATE weeks SET status = 'pending', extracted_at = NULL WHERE id = OLD.week_id;
  END;
  `,
  // goodparts-vj8u: a week's revision, bumped by every note change, so extraction marks a week
  // extracted only when the notes it read are still the notes (a save mid-run keeps it pending).
  `
  ALTER TABLE weeks ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
  DROP TRIGGER notes_reopen_on_insert;
  DROP TRIGGER notes_reopen_on_update;
  DROP TRIGGER notes_reopen_on_delete;
  CREATE TRIGGER notes_reopen_on_insert AFTER INSERT ON notes BEGIN
    UPDATE weeks SET status = 'pending', extracted_at = NULL, revision = revision + 1 WHERE id = NEW.week_id;
  END;
  CREATE TRIGGER notes_reopen_on_update AFTER UPDATE OF text ON notes BEGIN
    UPDATE weeks SET status = 'pending', extracted_at = NULL, revision = revision + 1 WHERE id = NEW.week_id;
  END;
  CREATE TRIGGER notes_reopen_on_delete AFTER DELETE ON notes BEGIN
    UPDATE weeks SET status = 'pending', extracted_at = NULL, revision = revision + 1 WHERE id = OLD.week_id;
  END;
  `,
  // goodparts-xc4g: the pick. One roster person picked, the others archived with the same stamp;
  // undo clears both. Archived people keep their mentions and stay linkable.
  `
  ALTER TABLE people ADD COLUMN picked_at TEXT;
  ALTER TABLE people ADD COLUMN archived_at TEXT;
  `,
  // goodparts-4uq0: the weeks an episode read, at the revision it read them, so a re-extraction of
  // any of them, not only the episode's own week, rewrites it. Episodes written before this step
  // have no rows here and are rewritten once.
  `
  CREATE TABLE episode_inputs (
    week_id TEXT NOT NULL REFERENCES episodes(week_id) ON DELETE CASCADE,
    input_week_id TEXT NOT NULL REFERENCES weeks(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    PRIMARY KEY (week_id, input_week_id)
  );
  `,
  // goodparts-b7nw: why a failed week failed, so the nightly run (a cold launch each night) can skip
  // a week too long to read until its notes change, instead of re-splitting it every night. Read
  // only while the week is failed; a note change sets it pending (the v4 triggers), which is the
  // "notes changed" signal, so the triggers stay as they are.
  `
  ALTER TABLE weeks ADD COLUMN failure_reason TEXT;
  `,
];

/**
 * Applies every step past the stored version, in order, each with its version stamp in one
 * transaction: an open interrupted mid-step leaves the schema and the version as they were, and
 * the next open retries the step instead of failing on a table that already exists.
 */
export async function migrate(driver: SqlDriver, steps: readonly string[] = MIGRATIONS): Promise<void> {
  await driver.exec('PRAGMA foreign_keys = ON');
  const [{ user_version }] = await driver.all<{ user_version: number }>('PRAGMA user_version');
  for (let v = user_version; v < steps.length; v += 1) {
    await driver.exec('BEGIN');
    try {
      await driver.exec(steps[v]);
      await driver.exec(`PRAGMA user_version = ${v + 1}`);
      await driver.exec('COMMIT');
    } catch (error) {
      await driver.exec('ROLLBACK');
      throw error;
    }
  }
}
