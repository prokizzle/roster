import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { RosterStore } from '../store/roster-store';
import { type EpisodeState, INITIAL_EPISODE_STATE, reduceEpisodeState } from './episode-state';
import { EmptyCastError, NoExtractedWeekError, type WeeklyEpisodeResult, type WeeklyProgress } from './weekly-episode';

export type WeeklyEpisodeRunner = (store: RosterStore, weekStartsOn: string, onProgress: (p: WeeklyProgress) => void) => Promise<WeeklyEpisodeResult>;

export interface UseWeeklyEpisodeOptions {
  openStore(): Promise<RosterStore>;
  run: WeeklyEpisodeRunner;
}

/** The newest week extraction has finished, by date, or null before the first one. */
export async function latestWeekStartsOn(store: RosterStore): Promise<string | null> {
  const dates = (await store.listWeeks()).filter((w) => w.status === 'extracted').map((w) => w.startsOn);
  return dates.length === 0 ? null : dates.reduce((a, b) => (a > b ? a : b));
}

/** Nothing to write yet: no extracted week, or no cast with nicknames in it. */
const isEmptyWeek = (error: unknown): boolean => error instanceof EmptyCastError || error instanceof NoExtractedWeekError;

/**
 * Runs the latest week's episode on mount and on `retry`. A run that finishes after unmount, or
 * after a newer run started, changes nothing.
 */
export function useWeeklyEpisode(options: UseWeeklyEpisodeOptions): { state: EpisodeState; retry(): void } {
  const [state, dispatch] = useReducer(reduceEpisodeState, INITIAL_EPISODE_STATE);
  const latest = useRef(options);
  latest.current = options;
  const runId = useRef(0);

  const start = useCallback(() => {
    runId.current += 1;
    const mine = runId.current;
    const live = () => mine === runId.current;
    dispatch({ type: 'start' });
    (async () => {
      const { openStore, run } = latest.current;
      const store = await openStore();
      const weekStartsOn = await latestWeekStartsOn(store);
      if (!live()) return;
      if (weekStartsOn === null) {
        dispatch({ type: 'noWeek' });
        return;
      }
      const result = await run(store, weekStartsOn, (phase) => {
        if (live()) dispatch({ type: 'progress', phase });
      });
      if (live()) dispatch({ type: 'ready', episode: result.episode, source: result.source });
    })().catch((error: unknown) => {
      if (!live()) return;
      dispatch(isEmptyWeek(error) ? { type: 'noWeek' } : { type: 'failed', error });
    });
  }, []);

  useEffect(() => {
    start();
    return () => {
      runId.current += 1;
    };
  }, [start]);

  return { state, retry: start };
}
