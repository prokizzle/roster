import type { StoredEpisode } from '../store/roster-store';
import type { WeeklyEpisodeResult, WeeklyProgress } from './weekly-episode';

/**
 * The episode screen's state (goodparts-0pp). On open the app reads the latest extracted week;
 * when the nightly job already wrote it the screen is ready at once, otherwise it shows each phase
 * while the model writes (decision 039, Q5: a progress UI for the 20 to 40 s fallback).
 */
export type EpisodeState =
  | { status: 'idle' }
  | { status: 'working'; phase: WeeklyProgress }
  | { status: 'ready'; episode: StoredEpisode; source: WeeklyEpisodeResult['source'] }
  | { status: 'failed'; message: string }
  /** No extracted week in the store yet. */
  | { status: 'empty' };

export type EpisodeEvent =
  | { type: 'start' }
  | { type: 'progress'; phase: WeeklyProgress }
  | { type: 'ready'; episode: StoredEpisode; source: WeeklyEpisodeResult['source'] }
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
      return { status: 'ready', episode: event.episode, source: event.source };
    case 'failed':
      return { status: 'failed', message: event.error instanceof Error && event.error.message ? event.error.message : FALLBACK_MESSAGE };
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
