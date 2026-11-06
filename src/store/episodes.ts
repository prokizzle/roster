import type { SqlDriver } from './driver';
import type { EpisodePath, NewEpisode, StoredEpisode } from './roster-store';

interface EpisodeRow {
  week_id: string;
  title: string;
  text: string;
  path: EpisodePath;
  written_at: string;
}

/** The episodes table (goodparts-0pp): one written episode per week, replaced on rewrite. */
export function episodeQueries(driver: SqlDriver, now: () => string) {
  return {
    async saveEpisode(weekId: string, episode: NewEpisode): Promise<void> {
      await driver.run(
        'INSERT INTO episodes (week_id, title, text, path, written_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(week_id) DO UPDATE SET title = excluded.title, text = excluded.text, path = excluded.path, written_at = excluded.written_at',
        [weekId, episode.title, episode.text, episode.path, now()],
      );
    },
    async episodeForWeek(weekId: string): Promise<StoredEpisode | null> {
      const rows = await driver.all<EpisodeRow>('SELECT week_id, title, text, path, written_at FROM episodes WHERE week_id = ?', [weekId]);
      if (rows.length === 0) return null;
      const r = rows[0];
      return { weekId: r.week_id, title: r.title, text: r.text, path: r.path, writtenAt: r.written_at };
    },
    async deleteEpisode(weekId: string): Promise<void> {
      await driver.run('DELETE FROM episodes WHERE week_id = ?', [weekId]);
    },
  };
}
