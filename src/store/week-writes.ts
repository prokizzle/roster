import type { SqlDriver } from './driver';
import type { NewMention, WeekFailureReason, WeekStatus } from './roster-store';

/**
 * A week's note revision (goodparts-vj8u). Every note insert, edit or delete bumps it (migration
 * 4), so extraction can mark a week only at the revision it read its notes at.
 */
export function revisionQueries(driver: SqlDriver, now: () => string) {
  return {
    async weekRevision(weekId: string): Promise<number> {
      const [row] = await driver.all<{ revision: number }>('SELECT revision FROM weeks WHERE id = ?', [weekId]);
      if (!row) throw new Error('week row missing');
      return row.revision;
    },
    async markWeekIfUnchanged(weekId: string, revision: number, status: WeekStatus, failureReason?: WeekFailureReason): Promise<boolean> {
      // The reason belongs to a failed mark only (goodparts-b7nw); any other mark clears it.
      await driver.run('UPDATE weeks SET status = ?, extracted_at = ?, failure_reason = ? WHERE id = ? AND revision = ?', [
        status,
        status === 'extracted' ? now() : null,
        status === 'failed' ? (failureReason ?? null) : null,
        weekId,
        revision,
      ]);
      // Read back rather than trust a change count: the connection is shared, so changes() could
      // belong to another caller's statement.
      const [row] = await driver.all<{ status: WeekStatus; revision: number }>('SELECT status, revision FROM weeks WHERE id = ?', [weekId]);
      return row !== undefined && row.revision === revision && row.status === status;
    },
  };
}

/** Writing a week's mentions: added after an extraction, or replacing the last one's (goodparts-vj8u). */
export function mentionWrites(driver: SqlDriver, now: () => string, newId: () => string) {
  const addMentions = async (weekId: string, mentions: readonly NewMention[]): Promise<void> => {
    const stamp = now();
    for (const m of mentions) {
      const personId = m.link.kind === 'linked' ? m.link.personId : null;
      const candidates = m.link.kind === 'ambiguous' ? m.link.candidateIds : [];
      await driver.run(
        'INSERT INTO mentions (id, week_id, person_id, label, relationship, context, valence, link_state, candidate_ids, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [newId(), weekId, personId, m.label, m.relationship, m.context, m.valence, m.link.kind, JSON.stringify(candidates), stamp],
      );
    }
  };
  return {
    addMentions,
    async replaceMentions(weekId: string, mentions: readonly NewMention[]): Promise<void> {
      await driver.run('DELETE FROM mentions WHERE week_id = ?', [weekId]);
      await addMentions(weekId, mentions);
    },
  };
}
