import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { RosterStore, StoredEpisode } from '../store/roster-store';
import { latestWeekStartsOn, useWeeklyEpisode, type WeeklyEpisodeRunner } from './useWeeklyEpisode';
import { EmptyCastError } from './weekly-episode';

const episode: StoredEpisode = { weekId: 'w2', title: 'T', text: 'T\n\nbody', path: 'onDevice', writtenAt: '2026-11-03T00:00:00.000Z' };
type WeekStatus = 'pending' | 'extracted' | 'failed';
const fakeStore = (weeks: (string | [string, WeekStatus])[]) =>
  ({
    listWeeks: async () =>
      weeks.map((w, i) => {
        const [startsOn, status] = Array.isArray(w) ? w : [w, 'extracted' as const];
        return { id: `w${i + 1}`, startsOn, status, extractedAt: null };
      }),
  }) as unknown as RosterStore;

describe('latestWeekStartsOn', () => {
  it('picks the newest extracted week by date, skipping pending and failed rows', async () => {
    expect(await latestWeekStartsOn(fakeStore([['2026-09-21', 'pending'], '2026-09-07', '2026-09-14', ['2026-09-28', 'failed']]))).toBe('2026-09-14');
    expect(await latestWeekStartsOn(fakeStore([['2026-09-21', 'pending']]))).toBeNull();
  });
});

describe('useWeeklyEpisode', () => {
  it('opens the store, runs the latest extracted week, reports progress, then is ready', async () => {
    const seen: string[] = [];
    const run: WeeklyEpisodeRunner = async (_store, weekStartsOn, onProgress) => {
      seen.push(weekStartsOn);
      onProgress('reading');
      onProgress('writing:onDevice');
      return { episode, source: 'written' };
    };
    const { result } = renderHook(() => useWeeklyEpisode({ openStore: async () => fakeStore(['2026-09-07', '2026-09-14']), run }));
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    expect(seen).toEqual(['2026-09-14']);
    expect(result.current.state).toEqual({ status: 'ready', episode, source: 'written' });
  });

  it('is empty when the store has no week, and failed with the message when the run throws; retry starts again', async () => {
    const empty = renderHook(() => useWeeklyEpisode({ openStore: async () => fakeStore([]), run: async () => { throw new Error('unreachable'); } }));
    await waitFor(() => expect(empty.result.current.state.status).toBe('empty'));
    const noCast = renderHook(() => useWeeklyEpisode({ openStore: async () => fakeStore(['2026-09-14']), run: async () => { throw new EmptyCastError('2026-09-14'); } }));
    await waitFor(() => expect(noCast.result.current.state.status).toBe('empty'));

    let attempts = 0;
    const run: WeeklyEpisodeRunner = async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('model gone');
      return { episode, source: 'stored' };
    };
    const { result } = renderHook(() => useWeeklyEpisode({ openStore: async () => fakeStore(['2026-09-14']), run }));
    await waitFor(() => expect(result.current.state).toEqual({ status: 'failed', message: 'model gone' }));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    expect(attempts).toBe(2);
  });
});
