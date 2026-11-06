import type { NightlyHandler } from '../../modules/foundation-models/src/nightly-types';
import type { ExtractionRunner } from './extraction-runner';

export interface NightlyDeps {
  subscribe(handler: NightlyHandler): { remove(): void };
  schedule(): Promise<void>;
  reportError(error: unknown): void;
  /** Overrides NIGHTLY_DEADLINE_MS, for tests. */
  deadlineMs?: number;
}

/**
 * The native side completes a delivered run after `NightlyTaskCoordinator.defaultTimeout` (300 s)
 * without firing the expiry signal, so JS stops itself a little earlier: no model work may run
 * once iOS considers the background task over.
 */
export const NIGHTLY_DEADLINE_MS = 290_000;

/** The run's stop: the task's expiry or the deadline, whichever comes first. */
async function withDeadline<T>(signal: AbortSignal, ms: number, work: (stop: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  const onExpiry = () => stop.abort();
  if (signal.aborted) stop.abort();
  else signal.addEventListener('abort', onExpiry, { once: true });
  const timer = setTimeout(() => stop.abort(), ms);
  try {
    return await work(stop.signal);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onExpiry);
  }
}

/**
 * Attaches the nightly BGProcessingTask to the same extraction run a note save starts
 * (goodparts-vj8u), and asks iOS for the next run. The native side resubmits after each run;
 * asking again at each launch only replaces the pending request. A refused schedule is reported,
 * never thrown: saves and app opens still extract.
 */
export function startNightlyExtraction(runner: ExtractionRunner, deps: NightlyDeps): { remove(): void } {
  let subscription: { remove(): void } = { remove: () => undefined };
  try {
    const deadline = deps.deadlineMs ?? NIGHTLY_DEADLINE_MS;
    subscription = deps.subscribe((_run, signal) => withDeadline(signal, deadline, (stop) => runner.runNow(stop)));
  } catch (error) {
    // Called at launch: a missing native module must not stop the app from opening.
    deps.reportError(error);
  }
  deps.schedule().catch(deps.reportError);
  return subscription;
}
