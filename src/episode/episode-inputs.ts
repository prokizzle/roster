import type { EpisodeInput, StoredEpisode } from '../store/roster-store';

/** An extracted week as it stands now: its revision and when it was last marked extracted. */
export interface CurrentInput extends EpisodeInput {
  extractedAt: string | null;
}

/**
 * Whether a stored episode's inputs no longer describe the weeks it would be built from
 * (goodparts-4uq0): a week joined or left, a week's notes changed since (its revision moved), or
 * a week was extracted again after the episode was written. Any of them rewrites the episode.
 */
export function episodeInputsChanged(stored: Pick<StoredEpisode, 'writtenAt' | 'inputs'>, current: readonly CurrentInput[]): boolean {
  if (stored.inputs.length !== current.length) return true;
  const recorded = new Map(stored.inputs.map((i) => [i.weekId, i.revision]));
  return current.some((week) => {
    const revision = recorded.get(week.weekId);
    if (revision === undefined || revision !== week.revision) return true;
    return week.extractedAt !== null && week.extractedAt > stored.writtenAt;
  });
}
