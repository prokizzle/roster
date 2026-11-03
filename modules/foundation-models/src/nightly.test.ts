import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NativeNightlyTask, NightlyRun } from './nightly-types';

type Listener = (payload: unknown) => void;
const listeners = new Map<string, Set<Listener>>();
const order: string[] = [];
function emit(event: string, payload: unknown) {
  for (const l of listeners.get(event) ?? []) l(payload);
}

const mockNative: NativeNightlyTask = {
  identifier: 'com.feelingmindful.roster.nightly',
  schedule: vi.fn(),
  cancel: vi.fn(),
  pendingRuns: vi.fn(),
  complete: vi.fn(),
  readLog: vi.fn(),
  addListener: vi.fn((event: string, listener: Listener) => {
    order.push('listen');
    const set = listeners.get(event) ?? new Set();
    set.add(listener);
    listeners.set(event, set);
    return { remove: () => set.delete(listener) };
  }),
};

vi.mock('expo', () => ({ requireNativeModule: vi.fn(() => mockNative) }));

const api = await import('./nightly');

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  listeners.clear();
  order.length = 0;
  vi.mocked(mockNative.pendingRuns).mockReset().mockResolvedValue([]);
  vi.mocked(mockNative.complete).mockReset().mockResolvedValue(true);
  vi.mocked(mockNative.schedule).mockReset();
});

const run1: NightlyRun = { runId: 'r1', startedAt: '2026-11-03T02:00:00Z' };

describe('subscribeNightlyTask', () => {
  it('performs a run that iOS started before JS subscribed', async () => {
    vi.mocked(mockNative.pendingRuns).mockResolvedValue([run1]);
    const handler = vi.fn(async () => 'completed' as const);
    const sub = api.subscribeNightlyTask(handler);
    await flush();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(run1, expect.any(AbortSignal));
    expect(mockNative.complete).toHaveBeenCalledWith('r1', 'completed', null);
    sub.remove();
  });

  it('handles a run once when it arrives both as an event and from the pull', async () => {
    vi.mocked(mockNative.pendingRuns).mockResolvedValue([run1]);
    const handler = vi.fn(async () => 'completed' as const);
    const sub = api.subscribeNightlyTask(handler);
    emit('onNightlyTask', run1);
    await flush();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(mockNative.complete).toHaveBeenCalledTimes(1);
    sub.remove();
  });

  it('subscribes to both events before pulling, so no run can fall between the two', () => {
    vi.mocked(mockNative.pendingRuns).mockImplementation(async () => {
      order.push('pull');
      return [];
    });
    api.subscribeNightlyTask(async () => 'completed').remove();
    expect(order).toEqual(['listen', 'listen', 'pull']);
  });

  it('reports a thrown handler as failed with the message', async () => {
    const sub = api.subscribeNightlyTask(async () => {
      throw new Error('model unavailable');
    });
    emit('onNightlyTask', run1);
    await flush();
    expect(mockNative.complete).toHaveBeenCalledWith('r1', 'failed', 'model unavailable');
    sub.remove();
  });

  it('passes a detail string through and never a non-string', async () => {
    const sub = api.subscribeNightlyTask(async () => ({ outcome: 'completed', detail: '4 mentions' }));
    emit('onNightlyTask', run1);
    await flush();
    expect(mockNative.complete).toHaveBeenCalledWith('r1', 'completed', '4 mentions');
    sub.remove();
  });

  it('aborts the run when iOS expires it', async () => {
    let aborted = false;
    let release!: () => void;
    const sub = api.subscribeNightlyTask(async (_run, signal) => {
      signal.addEventListener('abort', () => {
        aborted = true;
      });
      await new Promise<void>((r) => {
        release = r;
      });
      return 'completed';
    });
    emit('onNightlyTask', run1);
    await flush();
    emit('onNightlyTaskExpired', { runId: 'r1' });
    expect(aborted).toBe(true);
    release();
    await flush();
    // The native side already ended the run; completing again is harmless and returns false.
    expect(mockNative.complete).toHaveBeenCalledWith('r1', 'completed', null);
    sub.remove();
  });

  it('ignores a malformed event payload', async () => {
    const handler = vi.fn(async () => 'completed' as const);
    const sub = api.subscribeNightlyTask(handler);
    emit('onNightlyTask', { nope: 1 });
    await flush();
    expect(handler).not.toHaveBeenCalled();
    sub.remove();
  });

  it('stops delivering after remove', async () => {
    const handler = vi.fn(async () => 'completed' as const);
    api.subscribeNightlyTask(handler).remove();
    emit('onNightlyTask', run1);
    await flush();
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('scheduleNightlyTask', () => {
  it('resolves on ok and throws a typed error otherwise', async () => {
    vi.mocked(mockNative.schedule).mockResolvedValueOnce({ ok: true });
    await expect(api.scheduleNightlyTask({ earliestInSeconds: 3600 })).resolves.toBeUndefined();
    expect(mockNative.schedule).toHaveBeenCalledWith(3600);
    vi.mocked(mockNative.schedule).mockResolvedValueOnce({ ok: false, code: 'notPermitted', message: 'BGTaskSchedulerErrorDomain 1' });
    await expect(api.scheduleNightlyTask()).rejects.toMatchObject({ name: 'NightlyTaskScheduleError', code: 'notPermitted' });
    expect(mockNative.schedule).toHaveBeenLastCalledWith(null);
  });
});

describe('identifier', () => {
  it('matches the native constant', () => {
    expect(api.NIGHTLY_TASK_IDENTIFIER).toBe('com.feelingmindful.roster.nightly');
    expect(mockNative.identifier).toBe(api.NIGHTLY_TASK_IDENTIFIER);
  });
});
