// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { ContentBlockedError, ContextSizeExceededError, RateLimitedError } from '../../modules/foundation-models/src/errors';
import type { Availability, RespondRequest, RespondResult } from '../../modules/foundation-models/src/types';
import { openRosterStore, type RosterStore } from '../store/roster-store';
import { sharedStore } from '../store/shared-store';
import { nodeSqliteDriver } from '../store/test/node-sqlite-driver';
import type { Respond } from './extract-week';
import { createExtractionRunner, type ExtractionRunnerDeps, type ExtractionState } from './extraction-runner';
import { DETECTION_SCHEMA, ENRICHMENT_SCHEMA } from './schema';

let seq = 0;
const freshStore = () => openRosterStore(nodeSqliteDriver(), { newId: () => `id-${++seq}` });

const okRespond = (fail?: () => Error | null): Respond =>
  (async <T>(req: RespondRequest): Promise<RespondResult<T>> => {
    const err = fail?.();
    if (err) throw err;
    const json =
      req.schema === DETECTION_SCHEMA
        ? { persons: [{ name: 'Theo', kind: 'person', kindConfidence: 0.8, relationship: '', relationshipConfidence: 0, valence: 0.2, context: 'gym', triggeredParts: [] }] }
        : req.schema === ENRICHMENT_SCHEMA
          ? { people: [{ label: 'Theo', rosterKind: 'roster', firstName: 'Theo', nicknames: ['Deadlift', 'Spotter'], traits: [] }] }
          : { knownAs: 'Nobody' };
    return { content: '', json: json as T, inputTokens: 1, outputTokens: 1, seconds: 0 };
  }) as Respond;

const available = async (): Promise<Availability> => ({ status: 'available' });

async function setup(over: Partial<ExtractionRunnerDeps> = {}) {
  const store = await freshStore();
  const week = await store.upsertWeek('2026-11-02');
  await store.addNote(week.id, '2026-11-03', 'Gym with Theo.');
  // Like the app's store: a wipe leaves the next open a fresh, empty store.
  let current = store;
  const shared = sharedStore(async () => current, async () => {
    current = await freshStore();
  });
  const reportError = vi.fn();
  const runner = createExtractionRunner({ store: shared, respond: okRespond(), availability: available, nicknameExamples: () => [], reportError, ...over });
  const states: ExtractionState[] = [];
  runner.subscribe(() => states.push(runner.getState()));
  return { store, week, shared, runner, states, reportError };
}

const status = async (store: RosterStore) => (await store.listWeeks())[0].status;

describe('createExtractionRunner (goodparts-vj8u)', () => {
  it('runs, shows running with progress, then idle, and counts the extracted weeks', async () => {
    const { store, runner, states } = await setup();
    expect(runner.getState()).toEqual({ kind: 'idle', extractedRuns: 0 });
    await runner.request();
    expect(states.some((s) => s.kind === 'running')).toBe(true);
    expect(runner.getState()).toEqual({ kind: 'idle', extractedRuns: 1 });
    expect(await status(store)).toBe('extracted');
  });

  it('counts a run that cleared a deleted week’s mentions as a change, and a fresh empty week as none (goodparts-tyaw)', async () => {
    const { store, week, runner } = await setup();
    await runner.request();
    expect(runner.getState()).toEqual({ kind: 'idle', extractedRuns: 1 });
    await store.upsertWeek('2026-11-09');
    await runner.request();
    expect(runner.getState()).toEqual({ kind: 'idle', extractedRuns: 1 });
    const [note] = await store.notesForWeek(week.id);
    await store.removeNote(note.id);
    await runner.request();
    expect(runner.getState()).toEqual({ kind: 'idle', extractedRuns: 2 });
  });

  it('joins a request made while running and runs once more after it, so a save mid-run is read', async () => {
    let calls = 0;
    const { store, week, runner } = await setup({
      respond: okRespond(() => {
        calls += 1;
        return null;
      }),
    });
    const first = runner.request();
    const second = runner.request();
    await store.addNote(week.id, '2026-11-04', 'Theo again.');
    await Promise.all([first, second]);
    expect(await status(store)).toBe('extracted');
    expect(calls).toBeGreaterThan(0);
  });

  it('shows a refusal as blocked and a model error as model, never throwing', async () => {
    const blocked = await setup({ respond: okRespond(() => new ContentBlockedError('refusal', 'no')) });
    await blocked.runner.request();
    expect(blocked.runner.getState()).toMatchObject({ kind: 'failed', reason: 'blocked' });
    const model = await setup({ respond: okRespond(() => new RateLimitedError('slow', null)) });
    await model.runner.request();
    expect(model.runner.getState()).toMatchObject({ kind: 'failed', reason: 'model' });
    expect(model.reportError).not.toHaveBeenCalled();
    const tooLong = await setup({ respond: okRespond(() => new ContextSizeExceededError('too big')) });
    await tooLong.runner.request();
    expect(tooLong.runner.getState()).toMatchObject({ kind: 'failed', reason: 'tooLong' });
    expect(tooLong.reportError).not.toHaveBeenCalled();
  });

  it('shows a retryable reason, not tooLong, when one week is too long and another was refused', async () => {
    const { store } = await setup();
    const other = await store.upsertWeek('2026-11-09');
    await store.addNote(other.id, '2026-11-10', 'Rhea at dinner.');
    const mixed = createExtractionRunner({
      store: sharedStore(async () => store, async () => {}),
      respond: (async (req: RespondRequest) => {
        if (req.prompt.includes('Rhea')) throw new ContentBlockedError('refusal', 'no');
        throw new ContextSizeExceededError('too big');
      }) as Respond,
      availability: available,
      nicknameExamples: () => [],
      reportError: vi.fn(),
    });
    await mixed.request();
    expect(mixed.getState()).toMatchObject({ kind: 'failed', reason: 'blocked', weekStartsOn: '2026-11-09' });
  });

  it('keeps each failed week\'s reason across requests, so a later tooLong week never hides an older retry', async () => {
    const { store } = await setup();
    const tooLongNow = { on: false };
    const runner = createExtractionRunner({
      store: sharedStore(async () => store, async () => {}),
      respond: (async () => {
        if (tooLongNow.on) throw new ContextSizeExceededError('too big');
        throw new ContentBlockedError('refusal', 'no');
      }) as Respond,
      availability: available,
      nicknameExamples: () => [],
      reportError: vi.fn(),
    });
    await runner.request();
    expect(runner.getState()).toMatchObject({ kind: 'failed', reason: 'blocked' });
    tooLongNow.on = true;
    const next = await store.upsertWeek('2026-11-09');
    await store.addNote(next.id, '2026-11-10', 'Rhea at dinner.');
    await runner.request();
    expect(runner.getState()).toMatchObject({ kind: 'failed', reason: 'blocked', weekStartsOn: '2026-11-02' });
  });

  it('names the failed week: an older tooLong week stays named after the next week extracts (goodparts-54ld)', async () => {
    const { store } = await setup();
    const tooLongNow = { on: true };
    const runner = createExtractionRunner({
      store: sharedStore(async () => store, async () => {}),
      respond: okRespond(() => (tooLongNow.on ? new ContextSizeExceededError('too big') : null)),
      availability: available,
      nicknameExamples: () => [],
      reportError: vi.fn(),
    });
    await runner.request();
    expect(runner.getState()).toMatchObject({ kind: 'failed', reason: 'tooLong', weekStartsOn: '2026-11-02' });
    tooLongNow.on = false;
    const next = await store.upsertWeek('2026-11-09');
    await store.addNote(next.id, '2026-11-10', 'Theo again.');
    await runner.request();
    expect((await store.listWeeks()).find((w) => w.id === next.id)?.status).toBe('extracted');
    expect(runner.getState()).toMatchObject({ kind: 'failed', reason: 'tooLong', weekStartsOn: '2026-11-02' });
  });

  it('names the newest week when several failed for the shown reason (goodparts-54ld)', async () => {
    const { store, runner } = await setup({ respond: okRespond(() => new RateLimitedError('slow', null)) });
    const next = await store.upsertWeek('2026-11-09');
    await store.addNote(next.id, '2026-11-10', 'Rhea at dinner.');
    await runner.request();
    expect(runner.getState()).toMatchObject({ kind: 'failed', reason: 'model', weekStartsOn: '2026-11-09' });
  });

  it('keeps a lone tooLong week tooLong on a request that changes nothing', async () => {
    const { runner } = await setup({ respond: okRespond(() => new ContextSizeExceededError('too big')) });
    await runner.request();
    await runner.request();
    expect(runner.getState()).toMatchObject({ kind: 'failed', reason: 'tooLong' });
  });

  it('two nightly runs without a restart: the second makes no model call for the tooLong week, and still retries a model failure (goodparts-b7nw)', async () => {
    const { store } = await setup();
    const next = await store.upsertWeek('2026-11-09');
    await store.addNote(next.id, '2026-11-10', 'Rhea at dinner.');
    let rheaFails = true;
    const prompts: string[] = [];
    const runner = createExtractionRunner({
      store: sharedStore(async () => store, async () => {}),
      respond: (async <T>(req: RespondRequest): Promise<RespondResult<T>> => {
        prompts.push(req.prompt);
        // Keyed on each week's note text: the stub's detection answer names Theo for any week.
        if (req.prompt.includes('Gym with Theo.')) throw new ContextSizeExceededError('too big');
        if (req.prompt.includes('Rhea at dinner.') && rheaFails) throw new RateLimitedError('slow', null);
        return okRespond()(req);
      }) as Respond,
      availability: available,
      nicknameExamples: () => [],
      reportError: vi.fn(),
    });
    expect(await runner.runNow(new AbortController().signal)).toEqual({ outcome: 'failed', detail: 'model' });
    expect(prompts.some((p) => p.includes('Gym with Theo.'))).toBe(true);
    rheaFails = false;
    prompts.length = 0;
    expect(await runner.runNow(new AbortController().signal)).toEqual({ outcome: 'failed', detail: 'tooLong' });
    expect(prompts.some((p) => p.includes('Gym with Theo.'))).toBe(false);
    expect(prompts.some((p) => p.includes('Rhea at dinner.'))).toBe(true);
    expect(runner.getState()).toMatchObject({ kind: 'failed', reason: 'tooLong', weekStartsOn: '2026-11-02' });
  });

  it('knows why a week failed before this launch, so a fresh runner skips a tooLong week too (goodparts-b7nw)', async () => {
    const { store } = await setup({ respond: okRespond(() => new ContextSizeExceededError('too big')) });
    const first = createExtractionRunner({ store: sharedStore(async () => store, async () => {}), respond: okRespond(() => new ContextSizeExceededError('too big')), availability: available, nicknameExamples: () => [], reportError: vi.fn() });
    await first.request();
    let calls = 0;
    const relaunched = createExtractionRunner({
      store: sharedStore(async () => store, async () => {}),
      respond: okRespond(() => {
        calls += 1;
        return null;
      }),
      availability: available,
      nicknameExamples: () => [],
      reportError: vi.fn(),
    });
    expect(await relaunched.runNow(new AbortController().signal)).toEqual({ outcome: 'failed', detail: 'tooLong' });
    expect(calls).toBe(0);
    expect(relaunched.getState()).toMatchObject({ kind: 'failed', reason: 'tooLong', weekStartsOn: '2026-11-02' });
  });

  it('retries failed weeks on retry() and clears the failure', async () => {
    let fail = true;
    const { runner } = await setup({ respond: okRespond(() => (fail ? new RateLimitedError('slow', null) : null)) });
    await runner.request();
    fail = false;
    await runner.retry();
    expect(runner.getState()).toEqual({ kind: 'idle', extractedRuns: 1 });
  });

  it('publishes a cleared week even when a later week throws, so a mounted tab still drops its story (goodparts-tyaw)', async () => {
    let calls = 0;
    const { store, week, runner } = await setup({ respond: okRespond(() => (++calls > 2 ? new TypeError('bug') : null)) });
    await runner.request();
    expect(runner.getState()).toEqual({ kind: 'idle', extractedRuns: 1 });
    const [note] = await store.notesForWeek(week.id);
    await store.removeNote(note.id);
    const later = await store.upsertWeek('2026-11-09');
    await store.addNote(later.id, '2026-11-10', 'Rhea texted.');
    await runner.request();
    expect(runner.getState()).toEqual({ kind: 'failed', reason: 'error', weekStartsOn: null, extractedRuns: 2 });
    expect(await store.episodeForWeek(week.id)).toBeNull();
  });

  it('reports an unexpected error and shows it as failed, without throwing', async () => {
    const { runner, reportError } = await setup({ respond: okRespond(() => new TypeError('bug')) });
    await expect(runner.request()).resolves.toBeUndefined();
    expect(runner.getState()).toMatchObject({ kind: 'failed', reason: 'error' });
    expect(reportError).toHaveBeenCalledWith(expect.any(TypeError));
  });

  it('does nothing while the on-device model is unavailable', async () => {
    const respond = vi.fn(okRespond());
    const { store, runner } = await setup({ respond: respond as unknown as Respond, availability: async () => ({ status: 'unavailable', reason: 'modelNotReady' }) });
    await runner.request();
    expect(respond).not.toHaveBeenCalled();
    expect(await status(store)).toBe('pending');
    expect(runner.getState()).toEqual({ kind: 'idle', extractedRuns: 0 });
  });

  it('stops quietly when the store is being deleted', async () => {
    let release!: () => void;
    const store = await freshStore();
    const shared = sharedStore(async () => store, () => new Promise<void>((r) => (release = r)));
    const reportError = vi.fn();
    const runner = createExtractionRunner({ store: shared, respond: okRespond(), availability: available, nicknameExamples: () => [], reportError });
    const wiping = shared.wipe();
    await runner.request();
    release();
    await wiping;
    expect(runner.getState()).toEqual({ kind: 'idle', extractedRuns: 0 });
    expect(reportError).not.toHaveBeenCalled();
  });

  it('treats an error after a wipe began as the wipe, not a failure', async () => {
    const { shared, reportError, runner } = await setup({
      respond: okRespond(() => {
        void shared.wipe();
        return new TypeError('database is closed');
      }),
    });
    await runner.request();
    expect(runner.getState()).toEqual({ kind: 'idle', extractedRuns: 0 });
    expect(reportError).not.toHaveBeenCalled();
  });

  it('runs for the nightly task with its signal and says whether it completed', async () => {
    const { runner } = await setup();
    await expect(runner.runNow(new AbortController().signal)).resolves.toBe('completed');
    const failing = await setup({ respond: okRespond(() => new RateLimitedError('slow', null)) });
    await expect(failing.runner.runNow(new AbortController().signal)).resolves.toEqual({ outcome: 'failed', detail: 'model' });
  });

  it('stops a run the nightly task joined once its expiry fires, and starts no queued pass (both orders)', async () => {
    // A foreground run is going; the nightly task joins it, then expires mid-run.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = okRespond();
    const gated: Respond = (async (req: RespondRequest) => {
      await gate;
      return slow(req);
    }) as Respond;
    const first = await setup({ respond: gated });
    await first.store.addNote((await first.store.upsertWeek('2026-11-09')).id, '2026-11-10', 'Rhea.');
    const foreground = first.runner.request();
    const expiry = new AbortController();
    const nightly = first.runner.runNow(expiry.signal);
    expiry.abort();
    release();
    await Promise.all([foreground, nightly]);
    const weeks = await first.store.listWeeks();
    expect(weeks.filter((w) => w.status === 'pending').length).toBeGreaterThan(0);

    // The nightly task starts the run; a save queues another pass; expiry fires: no second pass.
    let passes = 0;
    const second = await setup({
      availability: async () => {
        passes += 1;
        return { status: 'available' };
      },
    });
    const expiry2 = new AbortController();
    const night = second.runner.runNow(expiry2.signal);
    const save = second.runner.request();
    expiry2.abort();
    await Promise.all([night, save]);
    expect(passes).toBe(1);
    expect(second.runner.getState().kind).not.toBe('running');
    // Without expiry, the same save does get its own pass.
    const third = await setup({
      availability: async () => {
        passes += 1;
        return { status: 'available' };
      },
    });
    passes = 0;
    await Promise.all([third.runner.runNow(new AbortController().signal), third.runner.request()]);
    expect(passes).toBe(2);
  });
});
