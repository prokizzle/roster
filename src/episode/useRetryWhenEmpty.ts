import { useEffect, useRef } from 'react';
import type { EpisodeState } from './episode-state';

/** Where the Episode tab's run stands: not yet started or writing, ended empty, or ended otherwise. */
export type EpisodeRunStatus = 'busy' | 'empty' | 'settled';

export const runStatus = (state: EpisodeState): EpisodeRunStatus => {
  if (state.status === 'idle' || state.status === 'working') return 'busy';
  return state.status === 'empty' ? 'empty' : 'settled';
};

/**
 * Retries an Episode tab sitting in its empty state after a roster write (goodparts-5jwk). A cast
 * with no nicknames has nothing to write, so a rename (or its undo) can be what it was waiting
 * for. Only the empty state retries: a written episode is not rewritten for a nickname change,
 * which would spend model calls on every rename.
 *
 * A change made while a run is writing is held until the run ends: the run may have read the
 * people before the rename, so an empty result retries and a written one passes it over
 * (Copilot on #1438).
 */
export function useRetryWhenEmpty(version: number, onScreen: boolean, status: EpisodeRunStatus, retry: () => void): void {
  const seen = useRef(version);
  useEffect(() => {
    if (version === seen.current || status === 'busy') return;
    if (status === 'settled') {
      seen.current = version;
      return;
    }
    if (!onScreen) return;
    seen.current = version;
    retry();
  }, [version, onScreen, status, retry]);
}
