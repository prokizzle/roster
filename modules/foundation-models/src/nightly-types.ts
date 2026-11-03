/** A BGProcessingTask run iOS started; `startedAt` is ISO 8601. */
export interface NightlyRun {
  readonly runId: string;
  readonly startedAt: string;
}

/** What the handler reports back; the native log keeps `expired`, `timedOut` and `interrupted` for itself. */
export type NightlyOutcome = 'completed' | 'failed';

export type NightlyHandlerResult = NightlyOutcome | { outcome: NightlyOutcome; detail?: string };

/** Performs one run. `signal` aborts when iOS expires the task; stop promptly, the native side already ended the run. */
export type NightlyHandler = (run: NightlyRun, signal: AbortSignal) => Promise<NightlyHandlerResult>;

export type NightlyLogOutcome = NightlyOutcome | 'expired' | 'timedOut' | 'interrupted';

export interface NightlyLogRecord {
  readonly runId: string;
  readonly kind: 'start' | 'end';
  readonly at: string;
  readonly durationSeconds: number | null;
  readonly outcome: NightlyLogOutcome | null;
  readonly detail: string | null;
}

export type NightlyScheduleCode = 'unavailable' | 'tooManyPendingTaskRequests' | 'notPermitted' | 'unknown';

export type NativeScheduleResult = { ok: true } | { ok: false; code: NightlyScheduleCode; message: string };

export interface NativeNightlyTask {
  readonly identifier: string;
  schedule(earliestInSeconds: number | null): Promise<NativeScheduleResult>;
  cancel(): Promise<void>;
  pendingRuns(): Promise<NightlyRun[]>;
  complete(runId: string, outcome: NightlyOutcome, detail: string | null): Promise<boolean>;
  readLog(limit: number): Promise<NightlyLogRecord[]>;
  addListener(event: 'onNightlyTask' | 'onNightlyTaskExpired', listener: (payload: unknown) => void): { remove(): void };
}
