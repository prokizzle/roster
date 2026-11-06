import type { NightlyHandlerResult } from '../../modules/foundation-models/src/nightly-types';
import type { Availability, ModelTarget } from '../../modules/foundation-models/src/types';
import type { RosterStore } from '../store/roster-store';
import { type SharedStore, StoreResetError } from '../store/shared-store';
import { extractPendingWeeks, type FailureReason, type PendingRunSummary } from './extract-pending';
import type { Respond } from './extract-week';

/**
 * The app's one extraction run (goodparts-vj8u), asked for by a note save, the app coming to the
 * foreground and the nightly task. One run at a time: a request made while one runs makes it go
 * round once more when it ends, so a note saved mid-run is read. Every outcome is a state the UI
 * shows; nothing here throws to its caller.
 *
 * "Delete everything" closes the connection under a run. An error once a wipe has begun is the
 * wipe, not a failure: the run stops quietly, and the next request starts on the fresh store.
 */

/** `error` is anything that is not the model's: a store failure or a bug. It is reported. */
export type ExtractionFailure = FailureReason | 'error';

/**
 * `extractedRuns` counts the runs that changed what an episode reads: a week stored, or a deleted
 * week's mentions cleared (goodparts-tyaw). The Episode tab rewrites when it moves; a run that
 * only found a fresh empty week leaves it where it was.
 */

export type ExtractionState =
  | { kind: 'idle'; extractedRuns: number }
  | { kind: 'running'; done: number; total: number; extractedRuns: number }
  | { kind: 'failed'; reason: ExtractionFailure; weekStartsOn: string | null; extractedRuns: number };

/**
 * The failed state names the week it speaks for (goodparts-54ld): the Notes tab shows only the
 * current week, so a status about an older week must say which, and must not promise an edit the
 * person cannot make. `null` for `error`, which is no one week's.
 */

export interface ExtractionRunnerDeps {
  store: SharedStore;
  respond: Respond;
  availability(target: ModelTarget): Promise<Availability>;
  /** Read at each run, so a bad seed pack is a reported run failure, not a crash at launch. */
  nicknameExamples(): readonly string[];
  /** Called with an unexpected error only; never with note text. */
  reportError(error: unknown): void;
}

export interface ExtractionRunner {
  getState(): ExtractionState;
  subscribe(listener: () => void): () => void;
  /** Extracts every pending week. Resolves when the run, and any run it queued, ends. */
  request(): Promise<void>;
  /** "Try again": pending and failed weeks. */
  retry(): Promise<void>;
  /** The nightly task's handler: pending and failed weeks, stopped by `signal`. */
  runNow(signal: AbortSignal): Promise<NightlyHandlerResult>;
}

interface RunOptions {
  includeFailed: boolean;
  signal?: AbortSignal;
}

const COMPLETED: NightlyHandlerResult = 'completed';
const failedResult = (reason: ExtractionFailure): NightlyHandlerResult => ({ outcome: 'failed', detail: reason });

/**
 * The reason shown when several weeks failed: the ones "Try again" can help first (a model
 * failure, then a refusal), then a week too long to read, which shows no "Try again" and so must
 * never hide the retry other weeks need.
 */
const REASON_ORDER: readonly FailureReason[] = ['model', 'blocked', 'tooLong'];

/**
 * Why each still-failed week failed, across runs: a request skips failed weeks, so this run's
 * summary alone cannot say what an older failure was. A week failed before this launch has no
 * remembered reason and counts as `model`, which offers "Try again" (a retry then names it).
 * Of the weeks with the shown reason, the newest is named: the current week when it is one.
 */
function failedWeek(known: ReadonlyMap<string, FailureReason>, failedWeeks: readonly string[]): { reason: FailureReason; weekStartsOn: string } | null {
  const failures = failedWeeks.map((startsOn) => ({ weekStartsOn: startsOn, reason: known.get(startsOn) ?? 'model' }));
  const reason = REASON_ORDER.find((r) => failures.some((f) => f.reason === r));
  if (reason === undefined) return null;
  const newest = failures.filter((f) => f.reason === reason).reduce((a, b) => (b.weekStartsOn > a.weekStartsOn ? b : a));
  return { reason, weekStartsOn: newest.weekStartsOn };
}

/**
 * One run at a time over `runOnce`. A request made while one runs makes it go round once more.
 * Every pass of one run shares `stop`. Any request that brings a signal (the nightly task's
 * expiry) is linked to it, whether it started the run or joined it, and once it fires no further
 * pass starts: iOS ends a background task that keeps working past expiry. A request dropped that
 * way is asked for again by the next save or return to the foreground.
 */
function singleFlight(runOnce: (options: RunOptions) => Promise<NightlyHandlerResult>): (options: RunOptions) => Promise<NightlyHandlerResult> {
  let active: Promise<NightlyHandlerResult> | null = null;
  let queued: RunOptions | null = null;
  let stop = new AbortController();
  const link = (signal: AbortSignal | undefined): void => {
    if (!signal) return;
    const controller = stop;
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', () => controller.abort(), { once: true });
  };

  return (options) => {
    if (active) {
      link(options.signal);
      queued = { includeFailed: options.includeFailed || queued?.includeFailed === true };
      return active;
    }
    stop = new AbortController();
    link(options.signal);
    const signal = stop.signal;
    active = (async () => {
      let next: RunOptions | null = options;
      let result: NightlyHandlerResult = COMPLETED;
      while (next && !signal.aborted) {
        result = await runOnce({ includeFailed: next.includeFailed, signal });
        next = queued;
        queued = null;
      }
      queued = null;
      return result;
    })().finally(() => {
      active = null;
    });
    return active;
  };
}

export function createExtractionRunner(deps: ExtractionRunnerDeps): ExtractionRunner {
  let state: ExtractionState = { kind: 'idle', extractedRuns: 0 };
  let reasons = new Map<string, FailureReason>();
  const listeners = new Set<() => void>();

  const setState = (next: ExtractionState): void => {
    state = next;
    for (const listener of listeners) listener();
  };
  const idle = (): void => setState({ kind: 'idle', extractedRuns: state.extractedRuns });

  // After an error: was the store deleted under the run? Either a wipe is running now, or it has
  // finished and the shared store hands out a new connection.
  const wasReset = async (error: unknown, store: RosterStore | undefined): Promise<boolean> => {
    if (error instanceof StoreResetError) return true;
    if (store === undefined) return false;
    try {
      return (await deps.store.open()) !== store;
    } catch (openError) {
      return openError instanceof StoreResetError;
    }
  };

  const finish = async (store: RosterStore, summary: PendingRunSummary, extractedRuns: number): Promise<NightlyHandlerResult> => {
    // The store decides which weeks are still failed; this run's failures update their reasons.
    const failedWeeks = (await store.listWeeks()).filter((w) => w.status === 'failed').map((w) => w.startsOn);
    const updated = new Map([...reasons, ...summary.failed.map((f) => [f.weekStartsOn, f.reason] as const)]);
    reasons = new Map(failedWeeks.flatMap((startsOn) => (updated.has(startsOn) ? [[startsOn, updated.get(startsOn) as FailureReason] as const] : [])));
    const failure = failedWeek(reasons, failedWeeks);
    if (failure === null) {
      setState({ kind: 'idle', extractedRuns });
      return COMPLETED;
    }
    setState({ kind: 'failed', ...failure, extractedRuns });
    return failedResult(failure.reason);
  };

  const runOnce = async (options: RunOptions): Promise<NightlyHandlerResult> => {
    let store: RosterStore | undefined;
    // Counted as the run goes, not from its summary: a run that throws on a later week has still
    // changed the roster, and a mounted Episode tab must hear about it (goodparts-tyaw).
    let changed = false;
    const extractedRuns = () => state.extractedRuns + (changed ? 1 : 0);
    try {
      store = await deps.store.open();
      // Unavailable is the Episode tab's state to show (goodparts-fzhh); the notes wait, pending.
      if ((await deps.availability('onDevice')).status !== 'available') {
        idle();
        return COMPLETED;
      }
      setState({ kind: 'running', done: 0, total: 0, extractedRuns: state.extractedRuns });
      const summary = await extractPendingWeeks(store, {
        respond: deps.respond,
        nicknameExamples: deps.nicknameExamples(),
        includeFailed: options.includeFailed,
        signal: options.signal,
        onProgress: (done, total) => setState({ kind: 'running', done, total, extractedRuns: state.extractedRuns }),
        onChange: () => {
          changed = true;
        },
      });
      return await finish(store, summary, extractedRuns());
    } catch (error) {
      if (await wasReset(error, store)) {
        idle();
        return COMPLETED;
      }
      deps.reportError(error);
      setState({ kind: 'failed', reason: 'error', weekStartsOn: null, extractedRuns: extractedRuns() });
      return failedResult('error');
    }
  };

  const run = singleFlight(runOnce);

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    request: async () => {
      await run({ includeFailed: false });
    },
    retry: async () => {
      await run({ includeFailed: true });
    },
    runNow: (signal) => run({ includeFailed: true, signal }),
  };
}
