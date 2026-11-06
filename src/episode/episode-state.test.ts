import { describe, expect, it } from 'vitest';
import type { StoredEpisode } from '../store/roster-store';
import { diagnosticsLine, INITIAL_EPISODE_STATE, progressLabel, reduceEpisodeState } from './episode-state';

const episode: StoredEpisode = { weekId: 'w', title: 'T', text: 'T\n\nbody', path: 'onDevice', writtenAt: '2026-11-03T00:00:00.000Z', inputs: [] };

describe('reduceEpisodeState', () => {
  it('walks start → progress → ready', () => {
    const s1 = reduceEpisodeState(INITIAL_EPISODE_STATE, { type: 'start' });
    expect(s1).toEqual({ status: 'working', phase: 'reading' });
    const s2 = reduceEpisodeState(s1, { type: 'progress', phase: 'writing:onDevice' });
    expect(s2).toEqual({ status: 'working', phase: 'writing:onDevice' });
    expect(reduceEpisodeState(s2, { type: 'ready', episode, source: 'written' })).toEqual({ status: 'ready', episode, source: 'written', fellBack: null });
  });

  it('carries the path the model took and whether PCC fell back, for the diagnostics line', () => {
    const ready = reduceEpisodeState(INITIAL_EPISODE_STATE, { type: 'ready', episode, source: 'written', fellBack: 'the PCC answer was not an episode' });
    expect(ready).toEqual({ status: 'ready', episode, source: 'written', fellBack: 'the PCC answer was not an episode' });
  });

  it('keeps the user-facing message on failure, and lets a start retry', () => {
    const failed = reduceEpisodeState({ status: 'working', phase: 'reading' }, { type: 'failed', error: new Error('model gone') });
    expect(failed).toEqual({ status: 'failed', message: 'model gone', errorName: 'Error' });
    const typed = new Error('quota');
    typed.name = 'QuotaError';
    expect(reduceEpisodeState(failed, { type: 'failed', error: typed })).toMatchObject({ errorName: 'QuotaError' });
    expect(reduceEpisodeState(failed, { type: 'failed', error: 'plain string' })).toMatchObject({ errorName: null });
    expect(reduceEpisodeState(failed, { type: 'start' })).toEqual({ status: 'working', phase: 'reading' });
  });

  it('says there is nothing to write when no week has been extracted', () => {
    expect(reduceEpisodeState(INITIAL_EPISODE_STATE, { type: 'noWeek' })).toEqual({ status: 'empty' });
  });
});

describe('progressLabel', () => {
  it('has copy for every phase, in her words, naming the device or Private Cloud Compute', () => {
    expect(progressLabel('reading')).toBe('Reading your week. Taking notes.');
    expect(progressLabel('choosingPath')).toBe('Deciding where to write this');
    expect(progressLabel('writing:onDevice')).toBe("Writing this week's episode on your phone");
    expect(progressLabel('writing:privateCloudCompute')).toBe("Writing this week's episode on Private Cloud Compute");
    expect(progressLabel('done')).toBe('Done');
  });

  it('diagnosticsLine names the path, the fallback and the source, or the typed error, and is null otherwise', () => {
    expect(diagnosticsLine({ status: 'ready', episode, source: 'stored', fellBack: null })).toBe('Written on your phone · no fallback · source: stored');
    expect(diagnosticsLine({ status: 'ready', episode: { ...episode, path: 'privateCloudCompute' }, source: 'written', fellBack: null })).toBe(
      'Written on Private Cloud Compute · no fallback · source: written',
    );
    expect(diagnosticsLine({ status: 'ready', episode, source: 'written', fellBack: 'PCC timed out' })).toBe(
      'Written on your phone · fell back from Private Cloud Compute: PCC timed out · source: written',
    );
    expect(diagnosticsLine({ status: 'failed', message: 'quota reached', errorName: 'QuotaError' })).toBe('QuotaError: quota reached');
    expect(diagnosticsLine({ status: 'failed', message: 'model gone', errorName: null })).toBe('model gone');
    expect(diagnosticsLine({ status: 'empty' })).toBeNull();
    expect(diagnosticsLine({ status: 'working', phase: 'reading' })).toBeNull();
  });
});
