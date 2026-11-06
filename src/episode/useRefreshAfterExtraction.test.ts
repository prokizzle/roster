import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useRefreshAfterExtraction } from './useRefreshAfterExtraction';

const mount = (initial: { runs: number; onScreen: boolean; busy: boolean }) => {
  const refresh = vi.fn();
  const hook = renderHook((p: typeof initial) => useRefreshAfterExtraction(p.runs, p.onScreen, p.busy, refresh), { initialProps: initial });
  return { refresh, rerender: hook.rerender };
};

describe('useRefreshAfterExtraction (goodparts-vj8u)', () => {
  it('does nothing on mount, and refreshes once per new extraction while on screen', () => {
    const { refresh, rerender } = mount({ runs: 2, onScreen: true, busy: false });
    expect(refresh).not.toHaveBeenCalled();
    rerender({ runs: 3, onScreen: true, busy: false });
    rerender({ runs: 3, onScreen: true, busy: false });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('waits until the tab is on screen, then refreshes once for every run it missed', () => {
    const { refresh, rerender } = mount({ runs: 0, onScreen: false, busy: false });
    rerender({ runs: 1, onScreen: false, busy: false });
    rerender({ runs: 2, onScreen: false, busy: false });
    expect(refresh).not.toHaveBeenCalled();
    rerender({ runs: 2, onScreen: true, busy: false });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('waits for a run that is writing to finish', () => {
    const { refresh, rerender } = mount({ runs: 0, onScreen: true, busy: true });
    rerender({ runs: 1, onScreen: true, busy: true });
    expect(refresh).not.toHaveBeenCalled();
    rerender({ runs: 1, onScreen: true, busy: false });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
