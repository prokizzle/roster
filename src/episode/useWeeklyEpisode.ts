import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { RosterStore } from '../store/roster-store';
import { type EpisodeState, INITIAL_EPISODE_STATE, reduceEpisodeState } from './episode-state';
import { EmptyCastError, NoExtractedWeekError, type WeeklyEpisodeResult, type WeeklyProgress } from './weekly-episode';

export type WeeklyEpisodeRunner = (store: RosterStore, weekStartsOn: string, onProgress: (p: WeeklyProgress) => void) => Promise<WeeklyEpisodeResult>;

export interface UseWeeklyEpisodeOptions {
  openStore(): Promise<RosterStore>;
  run: WeeklyEpisodeRunner;
  /** TestFlight only: seeds the synthetic sample week before a run and names it (sample-week.ts). */
  seedSample?(store: RosterStore): Promise<{ weekStartsOn: string }>;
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
 * after a newer run started, changes nothing. Runs are serialized: a tap while one is writing
 * waits for it, keeping that run's progress on screen, so two runs never seed or write the store
 * at once.
 */
export function useWeeklyEpisode(options: UseWeeklyEpisodeOptions): { state: EpisodeState; retry(): void; writeSample?: () => void } {
  const [state, dispatch] = useReducer(reduceEpisodeState, INITIAL_EPISODE_STATE);
  const latest = useRef(options);
  latest.current = options;
  const runId = useRef(0);
  const inFlight = useRef<Promise<void>>(Promise.resolve());

  const begin = useCallback((seed: boolean) => {
    runId.current += 1;
    const mine = runId.current;
    const live = () => mine === runId.current;
    const previous = inFlight.current;
    const work = (async () => {
      await previous.catch(() => undefined);
      if (!live()) return;
      dispatch({ type: 'start' });
      const { openStore, run, seedSample } = latest.current;
      const store = await openStore();
      const weekStartsOn = seed && seedSample ? (await seedSample(store)).weekStartsOn : await latestWeekStartsOn(store);
      if (!live()) return;
      if (weekStartsOn === null) {
        dispatch({ type: 'noWeek' });
        return;
      }
      const result = await run(store, weekStartsOn, (phase) => {
        if (live()) dispatch({ type: 'progress', phase });
      });
      if (live()) dispatch({ type: 'ready', episode: result.episode, source: result.source, fellBack: result.fellBack ?? null });
    })();
    inFlight.current = work;
    work.catch((error: unknown) => {
      if (!live()) return;
      dispatch(isEmptyWeek(error) ? { type: 'noWeek' } : { type: 'failed', error });
    });
  }, []);
  const start = useCallback(() => begin(false), [begin]);
  const seedAndRun = useCallback(() => begin(true), [begin]);
  /** Present only with a seeder, so no caller can seed by accident. */
  const writeSample = options.seedSample ? seedAndRun : undefined;

  useEffect(() => {
    start();
    return () => {
      runId.current += 1;
    };
  }, [start]);

  return { state, retry: start, writeSample };
}
