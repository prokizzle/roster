import { act, renderHook } from '@testing-library/react';
import { AppState } from 'react-native';
import { describe, expect, it, vi } from 'vitest';
import type { ExtractionRunner, ExtractionState } from './extraction-runner';
import { useExtractionOnOpen, useExtractionState } from './useExtraction';

function fakeRunner() {
  let state: ExtractionState = { kind: 'idle', extractedRuns: 0 };
  const listeners = new Set<() => void>();
  const runner: ExtractionRunner = {
    getState: () => state,
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    request: vi.fn(async () => undefined),
    retry: vi.fn(async () => undefined),
    runNow: vi.fn(async () => 'completed' as const),
  };
  const set = (next: ExtractionState) => {
    state = next;
    for (const l of listeners) l();
  };
  return { runner, set };
}

describe('useExtraction (goodparts-vj8u)', () => {
  it('follows the runner state', () => {
    const { runner, set } = fakeRunner();
    const { result } = renderHook(() => useExtractionState(runner));
    expect(result.current.kind).toBe('idle');
    act(() => set({ kind: 'running', done: 0, total: 2, extractedRuns: 0 }));
    expect(result.current).toEqual({ kind: 'running', done: 0, total: 2, extractedRuns: 0 });
  });

  it('extracts on open and each time the app comes back to the foreground', () => {
    let onChange: ((state: string) => void) | undefined;
    const remove = vi.fn();
    const listen = vi.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, handler: (state: string) => void) => {
      onChange = handler;
      return { remove };
    }) as typeof AppState.addEventListener);
    try {
      const { runner } = fakeRunner();
      const { unmount } = renderHook(() => useExtractionOnOpen(runner));
      expect(runner.request).toHaveBeenCalledTimes(1);
      act(() => onChange?.('background'));
      act(() => onChange?.('active'));
      expect(runner.request).toHaveBeenCalledTimes(2);
      unmount();
      expect(remove).toHaveBeenCalled();
    } finally {
      listen.mockRestore();
    }
  });
});
