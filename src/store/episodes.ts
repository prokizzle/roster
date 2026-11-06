import type { SqlDriver } from './driver';
import type { EpisodeInput, EpisodePath, NewEpisode, StoredEpisode } from './roster-store';

interface EpisodeRow {
  week_id: string;
  title: string;
  text: string;
  path: EpisodePath;
  written_at: string;
}

interface InputRow {
  input_week_id: string;
  revision: number;
}

/**
 * The episodes table (goodparts-0pp): one written episode per week, replaced on rewrite, with the
 * weeks it read in episode_inputs (goodparts-4uq0). The writes share no transaction on the shared
 * connection, so their order makes a save cut short read as stale: the old inputs go first, then
 * the episode row, then the inputs with the episode's own week last. Every current input set holds
 * the own week, so a partial set never matches.
 */
export function episodeQueries(driver: SqlDriver, now: () => string) {
  return {
    async saveEpisode(weekId: string, episode: NewEpisode): Promise<void> {
      await driver.run('DELETE FROM episode_inputs WHERE week_id = ?', [weekId]);
      await driver.run(
        'INSERT INTO episodes (week_id, title, text, path, written_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(week_id) DO UPDATE SET title = excluded.title, text = excluded.text, path = excluded.path, written_at = excluded.written_at',
        [weekId, episode.title, episode.text, episode.path, now()],
      );
      const ownLast = [...episode.inputs.filter((i) => i.weekId !== weekId), ...episode.inputs.filter((i) => i.weekId === weekId)];
      for (const input of ownLast) {
        await driver.run('INSERT INTO episode_inputs (week_id, input_week_id, revision) VALUES (?, ?, ?)', [weekId, input.weekId, input.revision]);
      }
    },
    async episodeForWeek(weekId: string): Promise<StoredEpisode | null> {
      const rows = await driver.all<EpisodeRow>('SELECT week_id, title, text, path, written_at FROM episodes WHERE week_id = ?', [weekId]);
      if (rows.length === 0) return null;
      const r = rows[0];
      const inputRows = await driver.all<InputRow>(
        'SELECT i.input_week_id, i.revision FROM episode_inputs i JOIN weeks w ON w.id = i.input_week_id WHERE i.week_id = ? ORDER BY w.starts_on',
        [weekId],
      );
      const inputs: EpisodeInput[] = inputRows.map((i) => ({ weekId: i.input_week_id, revision: i.revision }));
      return { weekId: r.week_id, title: r.title, text: r.text, path: r.path, writtenAt: r.written_at, inputs };
    },
    async deleteEpisode(weekId: string): Promise<void> {
      await driver.run('DELETE FROM episodes WHERE week_id = ?', [weekId]);
    },
  };
}
