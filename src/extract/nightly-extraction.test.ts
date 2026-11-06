import { describe, expect, it, vi } from 'vitest';
import type { NightlyHandler } from '../../modules/foundation-models/src/nightly-types';
import type { ExtractionRunner } from './extraction-runner';
import { startNightlyExtraction } from './nightly-extraction';

const runnerStub = (): ExtractionRunner => ({
  getState: () => ({ kind: 'idle', extractedRuns: 0 }),
  subscribe: () => () => undefined,
  request: vi.fn(async () => undefined),
  retry: vi.fn(async () => undefined),
  runNow: vi.fn(async () => 'completed' as const),
});

describe('startNightlyExtraction (goodparts-vj8u)', () => {
  it('hands each nightly run and its expiry signal to the runner, and schedules the next', async () => {
    let handler: NightlyHandler | undefined;
    const runner = runnerStub();
    const schedule = vi.fn(async () => undefined);
    const subscribe = (h: NightlyHandler) => {
      handler = h;
      return { remove: vi.fn() };
    };
    startNightlyExtraction(runner, { subscribe, schedule, reportError: vi.fn() });
    expect(schedule).toHaveBeenCalledTimes(1);
    const signal = new AbortController().signal;
    await expect(handler?.({ runId: 'r1', startedAt: '2026-11-05T03:00:00Z' }, signal)).resolves.toBe('completed');
    expect(runner.runNow).toHaveBeenCalledWith(expect.any(AbortSignal));
  });

  it('reports a refused schedule instead of throwing', async () => {
    const reportError = vi.fn();
    const refused = new Error('not permitted');
    startNightlyExtraction(runnerStub(), { subscribe: () => ({ remove: vi.fn() }), schedule: async () => Promise.reject(refused), reportError });
    await vi.waitFor(() => expect(reportError).toHaveBeenCalledWith(refused));
  });

  it('reports a subscribe that throws and still schedules', () => {
    const reportError = vi.fn();
    const schedule = vi.fn(async () => undefined);
    const broken = new Error('no native module');
    const sub = startNightlyExtraction(runnerStub(), {
      subscribe: () => {
        throw broken;
      },
      schedule,
      reportError,
    });
    expect(reportError).toHaveBeenCalledWith(broken);
    expect(schedule).toHaveBeenCalled();
    expect(() => sub.remove()).not.toThrow();
  });

  it('stops the run at its own deadline, which the native timeout never signals', async () => {
    let handler: NightlyHandler | undefined;
    let seen: AbortSignal | undefined;
    const runner = runnerStub();
    runner.runNow = vi.fn(async (stop: AbortSignal) => {
      seen = stop;
      await new Promise<void>((resolve) => stop.addEventListener('abort', () => resolve()));
      return 'completed' as const;
    });
    const subscribe = (h: NightlyHandler) => {
      handler = h;
      return { remove: vi.fn() };
    };
    startNightlyExtraction(runner, { subscribe, schedule: async () => undefined, reportError: vi.fn(), deadlineMs: 10 });
    const expiry = new AbortController();
    await handler?.({ runId: 'r2', startedAt: '2026-11-05T03:00:00Z' }, expiry.signal);
    expect(seen?.aborted).toBe(true);
    expect(expiry.signal.aborted).toBe(false);
  });

  it('passes the task’s own expiry through', async () => {
    let handler: NightlyHandler | undefined;
    let seen: AbortSignal | undefined;
    const runner = runnerStub();
    runner.runNow = vi.fn(async (stop: AbortSignal) => {
      seen = stop;
      return 'completed' as const;
    });
    const subscribe = (h: NightlyHandler) => {
      handler = h;
      return { remove: vi.fn() };
    };
    startNightlyExtraction(runner, { subscribe, schedule: async () => undefined, reportError: vi.fn() });
    const expiry = new AbortController();
    expiry.abort();
    await handler?.({ runId: 'r3', startedAt: '2026-11-05T03:00:00Z' }, expiry.signal);
    expect(seen?.aborted).toBe(true);
  });
});
