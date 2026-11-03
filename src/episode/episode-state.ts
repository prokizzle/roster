import type { EpisodePath, StoredEpisode } from '../store/roster-store';
import type { WeeklyEpisodeResult, WeeklyProgress } from './weekly-episode';

/**
 * The episode screen's state (goodparts-0pp). On open the app reads the latest extracted week;
 * when the nightly job already wrote it the screen is ready at once, otherwise it shows each phase
 * while the model writes (decision 039, Q5: a progress UI for the 20 to 40 s fallback).
 */
export type EpisodeState =
  | { status: 'idle' }
  | { status: 'working'; phase: WeeklyProgress }
  | {
      status: 'ready';
      /** `episode.path` is the model that wrote it, stored or written now. */
      episode: StoredEpisode;
      source: WeeklyEpisodeResult['source'];
      /** Why PCC fell back to the phone, when this run did. */
      fellBack: string | null;
    }
  | { status: 'failed'; message: string; errorName: string | null }
  /** No extracted week in the store yet. */
  | { status: 'empty' };

export type EpisodeEvent =
  | { type: 'start' }
  | { type: 'progress'; phase: WeeklyProgress }
  | { type: 'ready'; episode: StoredEpisode; source: WeeklyEpisodeResult['source']; fellBack?: string | null }
  | { type: 'failed'; error: unknown }
  | { type: 'noWeek' };

export const INITIAL_EPISODE_STATE: EpisodeState = { status: 'idle' };

const FALLBACK_MESSAGE = 'The episode could not be written. Try again in a moment.';

export function reduceEpisodeState(_state: EpisodeState, event: EpisodeEvent): EpisodeState {
  switch (event.type) {
    case 'start':
      return { status: 'working', phase: 'reading' };
    case 'progress':
      return { status: 'working', phase: event.phase };
    case 'ready':
      return { status: 'ready', episode: event.episode, source: event.source, fellBack: event.fellBack ?? null };
    case 'failed':
      return {
        status: 'failed',
        message: event.error instanceof Error && event.error.message ? event.error.message : FALLBACK_MESSAGE,
        errorName: event.error instanceof Error ? event.error.name : null,
      };
    case 'noWeek':
      return { status: 'empty' };
  }
}

const LABELS: Record<WeeklyProgress, string> = {
  reading: 'Reading your week',
  choosingPath: 'Picking where to write',
  'writing:onDevice': 'Writing this week’s episode on your phone',
  'writing:privateCloudCompute': 'Writing this week’s episode on Private Cloud Compute',
  done: 'Done',
};

export function progressLabel(phase: WeeklyProgress): string {
  return LABELS[phase];
}

const PATH_LABELS: Record<EpisodePath, string> = { onDevice: 'Written on your phone', privateCloudCompute: 'Written on Private Cloud Compute' };

/**
 * The TestFlight diagnostics line (goodparts-0pp): which model wrote the episode, whether PCC fell
 * back and why, and whether it was stored or written now; or the typed error on failure. Null for
 * a state without a result.
 */
export function diagnosticsLine(state: EpisodeState): string | null {
  if (state.status === 'failed') return state.errorName === null ? state.message : `${state.errorName}: ${state.message}`;
  if (state.status !== 'ready') return null;
  const fallback = state.fellBack === null ? 'no fallback' : `fell back from Private Cloud Compute: ${state.fellBack}`;
  return `${PATH_LABELS[state.episode.path]} · ${fallback} · source: ${state.source}`;
}
