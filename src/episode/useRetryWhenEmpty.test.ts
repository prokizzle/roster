import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { type EpisodeRunStatus, runStatus, useRetryWhenEmpty } from './useRetryWhenEmpty';

type Props = { version: number; onScreen: boolean; status: EpisodeRunStatus };
const mount = (initial: Props) => {
  const retry = vi.fn();
  const hook = renderHook((p: Props) => useRetryWhenEmpty(p.version, p.onScreen, p.status, retry), { initialProps: initial });
  return { retry, rerender: hook.rerender };
};

describe('useRetryWhenEmpty (goodparts-5jwk)', () => {
  it('does nothing on mount, and retries once per roster change while empty and on screen', () => {
    const { retry, rerender } = mount({ version: 0, onScreen: true, status: 'empty' });
    expect(retry).not.toHaveBeenCalled();
    rerender({ version: 1, onScreen: true, status: 'empty' });
    rerender({ version: 1, onScreen: true, status: 'empty' });
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('waits for the tab: a rename made on the Roster tab retries when Episode comes on screen', () => {
    const { retry, rerender } = mount({ version: 0, onScreen: false, status: 'empty' });
    rerender({ version: 1, onScreen: false, status: 'empty' });
    expect(retry).not.toHaveBeenCalled();
    rerender({ version: 1, onScreen: true, status: 'empty' });
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('leaves a written episode alone, and does not retry later for a change it already saw', () => {
    const { retry, rerender } = mount({ version: 0, onScreen: true, status: 'settled' });
    rerender({ version: 1, onScreen: true, status: 'settled' });
    rerender({ version: 1, onScreen: true, status: 'empty' });
    expect(retry).not.toHaveBeenCalled();
    rerender({ version: 2, onScreen: true, status: 'empty' });
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('keeps a change made during a run: a run that ends empty retries (Copilot on #1438)', () => {
    const { retry, rerender } = mount({ version: 0, onScreen: true, status: 'busy' });
    rerender({ version: 1, onScreen: true, status: 'busy' });
    expect(retry).not.toHaveBeenCalled();
    rerender({ version: 1, onScreen: true, status: 'empty' });
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('a change made during a run that ends written is passed over', () => {
    const { retry, rerender } = mount({ version: 0, onScreen: true, status: 'busy' });
    rerender({ version: 1, onScreen: true, status: 'busy' });
    rerender({ version: 1, onScreen: true, status: 'settled' });
    rerender({ version: 1, onScreen: true, status: 'empty' });
    expect(retry).not.toHaveBeenCalled();
  });

  it('maps the episode state: idle and working are busy, empty is empty, ready and failed are settled', () => {
    expect(runStatus({ status: 'idle' })).toBe('busy');
    expect(runStatus({ status: 'working', phase: 'reading' })).toBe('busy');
    expect(runStatus({ status: 'empty' })).toBe('empty');
    expect(runStatus({ status: 'failed', message: 'x', errorName: null })).toBe('settled');
  });
});
