import { act, renderHook, waitFor } from '@testing-library/react';
import { AppState } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Availability } from '../../modules/foundation-models/src/types';
import { useModelAvailability } from './useModelAvailability';

const available: Availability = { status: 'available' };
const off: Availability = { status: 'unavailable', reason: 'appleIntelligenceNotEnabled' };

afterEach(() => vi.restoreAllMocks());

describe('useModelAvailability', () => {
  it('starts checking, then reports what the probe says', async () => {
    const { result } = renderHook(() => useModelAvailability(async () => available));
    expect(result.current.status).toBe('checking');
    await waitFor(() => expect(result.current.status).toBe('available'));
  });

  it('counts a probe that throws as unavailable, never an error', async () => {
    const { result } = renderHook(() => useModelAvailability(async () => Promise.reject(new Error('native gone'))));
    await waitFor(() => expect(result.current.status).toBe('unavailable'));
  });

  it('checks again when the app returns to the foreground', async () => {
    let listener: ((s: string) => void) | undefined;
    vi.spyOn(AppState, 'addEventListener').mockImplementation((_type, fn) => {
      listener = fn as (s: string) => void;
      return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
    });
    let answer: Availability = off;
    const probe = vi.fn(async () => answer);
    const { result } = renderHook(() => useModelAvailability(probe));
    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    answer = available;
    act(() => listener?.('background'));
    expect(probe).toHaveBeenCalledTimes(1);
    act(() => listener?.('active'));
    await waitFor(() => expect(result.current.status).toBe('available'));
  });

  it('keeps the latest answer when an older check resolves last', async () => {
    let resolveFirst: (a: Availability) => void = () => undefined;
    const calls = [new Promise<Availability>((r) => (resolveFirst = r)), Promise.resolve(available)];
    const probe = vi.fn(() => calls.shift() as Promise<Availability>);
    const { result } = renderHook(() => useModelAvailability(probe));
    act(() => result.current.recheck());
    await waitFor(() => expect(result.current.status).toBe('available'));
    await act(async () => resolveFirst(off));
    expect(result.current.status).toBe('available');
  });
});

describe('useModelAvailability with a probe that throws synchronously', () => {
  it('reports unavailable instead of throwing', async () => {
    const probe = () => {
      throw new Error('Cannot find native module');
    };
    const { result } = renderHook(() => useModelAvailability(probe as unknown as () => Promise<Availability>));
    await waitFor(() => expect(result.current.status).toBe('unavailable'));
  });
});

describe('useModelAvailability while the model downloads', () => {
  it('asks again on a timer until the model is ready, and never for other reasons', async () => {
    const downloading: Availability = { status: 'unavailable', reason: 'modelNotReady' };
    let answer: Availability = downloading;
    const probe = vi.fn(async () => answer);
    const { result } = renderHook(() => useModelAvailability(probe, 10));
    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    answer = available;
    await waitFor(() => expect(result.current.status).toBe('available'));
    const calls = probe.mock.calls.length;
    await new Promise((r) => setTimeout(r, 40));
    expect(probe).toHaveBeenCalledTimes(calls);

    const offProbe = vi.fn(async () => off);
    renderHook(() => useModelAvailability(offProbe, 10));
    await new Promise((r) => setTimeout(r, 40));
    expect(offProbe).toHaveBeenCalledTimes(1);
  });

  it('stops asking after unmount', async () => {
    const probe = vi.fn(async (): Promise<Availability> => ({ status: 'unavailable', reason: 'modelNotReady' }));
    const { unmount } = renderHook(() => useModelAvailability(probe, 10));
    await waitFor(() => expect(probe).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    unmount();
    const calls = probe.mock.calls.length;
    await new Promise((r) => setTimeout(r, 40));
    expect(probe).toHaveBeenCalledTimes(calls);
  });
});
