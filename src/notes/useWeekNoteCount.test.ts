import { act, renderHook, waitFor } from '@testing-library/react';
import { AppState } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RosterStore } from '../store/roster-store';
import { useWeekNoteCount } from './useWeekNoteCount';

afterEach(() => vi.restoreAllMocks());

const today = () => '2026-11-05';

function fakeStore(notes: Record<string, number>) {
  const store = {
    listWeeks: vi.fn(async () => Object.keys(notes).map((startsOn) => ({ id: `w-${startsOn}`, startsOn, status: 'open' }))),
    notesForWeek: vi.fn(async (id: string) => Array.from({ length: notes[id.slice(2)] ?? 0 }, (_, i) => ({ id: `n${i}` }))),
    upsertWeek: vi.fn(),
  };
  return { store, open: async () => store as unknown as RosterStore };
}

describe('useWeekNoteCount', () => {
  it("counts this week's notes, read-only", async () => {
    const { store, open } = fakeStore({ '2026-11-02': 3, '2026-10-26': 9 });
    const { result } = renderHook(() => useWeekNoteCount(open, today, true));
    await waitFor(() => expect(result.current).toBe(3));
    expect(store.upsertWeek).not.toHaveBeenCalled();
  });

  it('is zero when the week has no row yet', async () => {
    const { open } = fakeStore({});
    const { result } = renderHook(() => useWeekNoteCount(open, today, true));
    await waitFor(() => expect(result.current).toBe(0));
  });

  it('waits while hidden, and recounts when shown and on foreground', async () => {
    let listener: ((s: string) => void) | undefined;
    vi.spyOn(AppState, 'addEventListener').mockImplementation((_t, fn) => {
      listener = fn as (s: string) => void;
      return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
    });
    const counts = { '2026-11-02': 1 };
    const { store, open } = fakeStore(counts);
    const { result, rerender } = renderHook(({ active }) => useWeekNoteCount(open, today, active), { initialProps: { active: false } });
    expect(store.listWeeks).not.toHaveBeenCalled();
    rerender({ active: true });
    await waitFor(() => expect(result.current).toBe(1));
    counts['2026-11-02'] = 2;
    act(() => listener?.('active'));
    await waitFor(() => expect(result.current).toBe(2));
  });

  it('shows no number when the store fails', async () => {
    const { result } = renderHook(() => useWeekNoteCount(async () => Promise.reject(new Error('locked')), today, true));
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current).toBeUndefined();
  });

  it('keeps the newest count when an older recount resolves last', async () => {
    let listener: ((s: string) => void) | undefined;
    vi.spyOn(AppState, 'addEventListener').mockImplementation((_t, fn) => {
      listener = fn as (s: string) => void;
      return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
    });
    const resolvers: ((n: number) => void)[] = [];
    const store = {
      listWeeks: async () => [{ id: 'w', startsOn: '2026-11-02', status: 'open' }],
      notesForWeek: () => new Promise((resolve) => resolvers.push((n) => resolve(Array.from({ length: n }, () => ({}))))),
    };
    const open = async () => store as unknown as RosterStore;
    const { result } = renderHook(() => useWeekNoteCount(open, today, true));
    await waitFor(() => expect(resolvers).toHaveLength(1));
    act(() => listener?.('active'));
    await waitFor(() => expect(resolvers).toHaveLength(2));
    await act(async () => resolvers[1](5));
    await act(async () => resolvers[0](2));
    expect(result.current).toBe(5);
  });
});
