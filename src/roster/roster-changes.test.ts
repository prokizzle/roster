import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createRosterChanges, useRosterVersion } from './roster-changes';

describe('roster changes (goodparts-5jwk)', () => {
  it('counts each bump and tells subscribers; an unsubscribed listener hears nothing', () => {
    const changes = createRosterChanges();
    const listener = vi.fn();
    const stop = changes.subscribe(listener);
    changes.bump();
    expect(changes.getVersion()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    changes.bump();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('re-renders a hook with the new version', () => {
    const changes = createRosterChanges();
    const { result } = renderHook(() => useRosterVersion(changes));
    expect(result.current).toBe(0);
    act(() => changes.bump());
    expect(result.current).toBe(1);
  });
});
