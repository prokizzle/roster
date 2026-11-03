import { requireNativeModule } from 'expo';
import type { NativeNightlyTask, NightlyHandler, NightlyHandlerResult, NightlyLogRecord, NightlyRun, NightlyScheduleCode } from './nightly-types';

export type * from './nightly-types';

/** Mirrors `nightlyTaskIdentifier` in ios/Core/NightlyTaskLog.swift and the config plugin; plugin.test.ts pins all three. */
export const NIGHTLY_TASK_IDENTIFIER = 'com.feelingmindful.roster.nightly';

let nativeModule: NativeNightlyTask | undefined;
function native(): NativeNightlyTask {
  nativeModule ??= requireNativeModule<NativeNightlyTask>('RosterNightlyTask');
  return nativeModule;
}

export class NightlyTaskScheduleError extends Error {
  constructor(
    readonly code: NightlyScheduleCode,
    message: string,
  ) {
    super(message);
    this.name = 'NightlyTaskScheduleError';
  }
}

/**
 * Asks iOS for the next run: on external power, no network needed, no sooner than `earliestInSeconds`.
 * The native handler resubmits after each run, so one call at first launch keeps the cadence.
 */
export async function scheduleNightlyTask(options: { earliestInSeconds?: number } = {}): Promise<void> {
  const result = await native().schedule(options.earliestInSeconds ?? null);
  if (!result.ok) throw new NightlyTaskScheduleError(result.code, result.message);
}

export function cancelNightlyTask(): Promise<void> {
  return native().cancel();
}

export function readNightlyLog(limit = 50): Promise<NightlyLogRecord[]> {
  return native().readLog(limit);
}

function isRun(payload: unknown): payload is NightlyRun {
  if (typeof payload !== 'object' || payload === null) return false;
  const p = payload as Record<string, unknown>;
  return typeof p.runId === 'string' && typeof p.startedAt === 'string';
}

function normalise(result: NightlyHandlerResult): { outcome: 'completed' | 'failed'; detail: string | null } {
  if (typeof result === 'string') return { outcome: result, detail: null };
  return { outcome: result.outcome, detail: typeof result.detail === 'string' ? result.detail : null };
}

/**
 * Subscribe to nightly runs. Each run reaches `handler` exactly once, whether iOS started it
 * before JS booted (pulled from the native pending buffer, after the listener is attached so no
 * run can fall between the two) or while JS was listening (pushed as an event). The handler's
 * result, or its thrown error, completes the run natively.
 */
export function subscribeNightlyTask(handler: NightlyHandler): { remove(): void } {
  const seen = new Set<string>();
  const controllers = new Map<string, AbortController>();
  let removed = false;

  const perform = async (run: NightlyRun) => {
    if (removed || seen.has(run.runId)) return;
    seen.add(run.runId);
    const controller = new AbortController();
    controllers.set(run.runId, controller);
    let result: { outcome: 'completed' | 'failed'; detail: string | null };
    try {
      result = normalise(await handler(run, controller.signal));
    } catch (error) {
      result = { outcome: 'failed', detail: error instanceof Error ? error.message : String(error) };
    } finally {
      controllers.delete(run.runId);
    }
    await native().complete(run.runId, result.outcome, result.detail);
  };

  const runSub = native().addListener('onNightlyTask', (payload) => {
    if (isRun(payload)) void perform(payload);
  });
  const expiredSub = native().addListener('onNightlyTaskExpired', (payload) => {
    const runId = (payload as { runId?: unknown } | null)?.runId;
    if (typeof runId === 'string') controllers.get(runId)?.abort();
  });
  void native()
    .pendingRuns()
    .then((runs) => {
      for (const run of runs) void perform(run);
    });

  return {
    remove() {
      removed = true;
      runSub.remove();
      expiredSub.remove();
      for (const controller of controllers.values()) controller.abort();
    },
  };
}
