import { describe, expect, it } from 'vitest';
import type { StoredEpisode } from '../store/roster-store';
import { INITIAL_EPISODE_STATE, progressLabel, reduceEpisodeState } from './episode-state';

const episode: StoredEpisode = { weekId: 'w', title: 'T', text: 'T\n\nbody', path: 'onDevice', writtenAt: '2026-11-03T00:00:00.000Z' };

describe('reduceEpisodeState', () => {
  it('walks start → progress → ready', () => {
    const s1 = reduceEpisodeState(INITIAL_EPISODE_STATE, { type: 'start' });
    expect(s1).toEqual({ status: 'working', phase: 'reading' });
    const s2 = reduceEpisodeState(s1, { type: 'progress', phase: 'writing:onDevice' });
    expect(s2).toEqual({ status: 'working', phase: 'writing:onDevice' });
    expect(reduceEpisodeState(s2, { type: 'ready', episode, source: 'written' })).toEqual({ status: 'ready', episode, source: 'written' });
  });

  it('keeps the user-facing message on failure, and lets a start retry', () => {
    const failed = reduceEpisodeState({ status: 'working', phase: 'reading' }, { type: 'failed', error: new Error('model gone') });
    expect(failed).toEqual({ status: 'failed', message: 'model gone' });
    expect(reduceEpisodeState(failed, { type: 'start' })).toEqual({ status: 'working', phase: 'reading' });
  });

  it('says there is nothing to write when no week has been extracted', () => {
    expect(reduceEpisodeState(INITIAL_EPISODE_STATE, { type: 'noWeek' })).toEqual({ status: 'empty' });
  });
});

describe('progressLabel', () => {
  it('has copy for every phase, in her words, naming the device or Private Cloud Compute', () => {
    expect(progressLabel('reading')).toBe('Reading your week');
    expect(progressLabel('choosingPath')).toBe('Picking where to write');
    expect(progressLabel('writing:onDevice')).toBe('Writing this week’s episode on your phone');
    expect(progressLabel('writing:privateCloudCompute')).toBe('Writing this week’s episode on Private Cloud Compute');
    expect(progressLabel('done')).toBe('Done');
  });
});
