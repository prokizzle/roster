// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { ContentBlockedError, ContextSizeExceededError, RateLimitedError } from '../../modules/foundation-models/src/errors';
import { NOTE_MAX_CHARS } from '../store/notes';
import type { RespondRequest, RespondResult } from '../../modules/foundation-models/src/types';
import { openRosterStore, type RosterStore } from '../store/roster-store';
import { nodeSqliteDriver } from '../store/test/node-sqlite-driver';
import { latestWeekStartsOn } from '../episode/useWeeklyEpisode';
import { extractPendingWeeks } from './extract-pending';
import type { Respond } from './extract-week';
import { DETECTION_SCHEMA, ENRICHMENT_SCHEMA, RESOLUTION_SCHEMA } from './schema';

/** Nicknames that carry no name; the `${n} Nickname` candidates carry the first name, so parsing drops them (goodparts-a81z). */
const NICKNAME_OF: Record<string, string> = { Rhea: 'Quiet Storm', Theo: 'Chalk Bag', Devon: 'Night Owl' };

let seq = 0;
const freshStore = () => openRosterStore(nodeSqliteDriver(), { newId: () => `id-${++seq}` });

const person = (name: string, context = `about ${name}`) => ({
  name, kind: 'person', kindConfidence: 0.8, relationship: '', relationshipConfidence: 0, valence: 0.3, context, triggeredParts: [],
});

/** Detects the capitalised names in the prompt it is given; enriches each with one nickname. */
function namesRespond(opts: { throwOn?: (prompt: string) => Error | null; onCall?: (req: RespondRequest) => Promise<void> | void } = {}) {
  const calls: RespondRequest[] = [];
  const respond: Respond = async <T>(req: RespondRequest): Promise<RespondResult<T>> => {
    calls.push(req);
    await opts.onCall?.(req);
    const err = opts.throwOn?.(req.prompt);
    if (err) throw err;
    const names = [...new Set(req.prompt.match(/\b(Rhea|Theo|Devon|Marcus)\b/g) ?? [])];
    let json: unknown;
    if (req.schema === DETECTION_SCHEMA) json = { persons: names.map((n) => person(n)) };
    else if (req.schema === ENRICHMENT_SCHEMA)
      json = { people: names.map((n) => ({ label: n, rosterKind: 'roster', firstName: n, nicknames: [`${n} Nickname`, `The ${n}`, NICKNAME_OF[n] ?? 'Spare Key'], traits: ['calm'] })) };
    else if (req.schema === RESOLUTION_SCHEMA) json = { knownAs: 'Nobody' };
    return { content: JSON.stringify(json), json: json as T, inputTokens: 1, outputTokens: 1, seconds: 0 };
  };
  return { respond, calls };
}

async function weekWithNotes(store: RosterStore, startsOn: string, ...texts: string[]) {
  const week = await store.upsertWeek(startsOn);
  for (const t of texts) await store.addNote(week.id, startsOn, t);
  return week;
}

const statusOf = async (store: RosterStore, startsOn: string) => (await store.listWeeks()).find((w) => w.startsOn === startsOn)?.status;

describe('extractPendingWeeks (goodparts-vj8u)', () => {
  it('clears a deleted week’s mentions and stored episode and reports it; a fresh empty week is a no-op (goodparts-tyaw)', async () => {
    const store = await freshStore();
    const week = await weekWithNotes(store, '2026-11-02', 'Gym with Theo.');
    const { respond } = namesRespond();
    await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    await store.saveEpisode(week.id, { title: 'Spotter Season', text: 'Spotter Season\n\nTheo Nickname moved up.', path: 'onDevice', inputs: [] });
    const [note] = await store.notesForWeek(week.id);
    await store.removeNote(note.id);
    const fresh = await store.upsertWeek('2026-11-09');

    const summary = await extractPendingWeeks(store, { respond, nicknameExamples: [] });

    expect(summary.empty).toEqual(['2026-11-02', '2026-11-09']);
    expect(summary.cleared).toEqual(['2026-11-02']);
    expect(await store.mentionsForWeek(week.id)).toEqual([]);
    expect(await store.episodeForWeek(week.id)).toBeNull();
    expect(await statusOf(store, '2026-11-02')).toBe('pending');
    expect(await store.mentionsForWeek(fresh.id)).toEqual([]);
  });

  it('clears a week left with an episode but no mentions, so an interrupted cleanup finishes next run (goodparts-tyaw)', async () => {
    const store = await freshStore();
    const week = await store.upsertWeek('2026-11-02');
    await store.saveEpisode(week.id, { title: 'Spotter Season', text: 'Spotter Season\n\nTheo Nickname moved up.', path: 'onDevice', inputs: [] });
    const { respond } = namesRespond();

    const summary = await extractPendingWeeks(store, { respond, nicknameExamples: [] });

    expect(summary.cleared).toEqual(['2026-11-02']);
    expect(await store.episodeForWeek(week.id)).toBeNull();
  });

  it('reports the cleared week once its episode is gone, even if clearing the mentions then throws (goodparts-tyaw)', async () => {
    const store = await freshStore();
    const week = await weekWithNotes(store, '2026-11-02', 'Gym with Theo.');
    const { respond } = namesRespond();
    await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    await store.saveEpisode(week.id, { title: 'Spotter Season', text: 'Spotter Season\n\nTheo Nickname moved up.', path: 'onDevice', inputs: [] });
    const [note] = await store.notesForWeek(week.id);
    await store.removeNote(note.id);
    const broken: RosterStore = { ...store, replaceMentions: async () => { throw new TypeError('disk'); } };
    const onChange = vi.fn();

    await expect(extractPendingWeeks(broken, { respond, nicknameExamples: [], onChange })).rejects.toThrow('disk');

    expect(onChange).toHaveBeenCalledWith('2026-11-02');
    expect(await store.episodeForWeek(week.id)).toBeNull();
  });

  it('extracts a pending week from its notes and links new people to new roster rows', async () => {
    const store = await freshStore();
    const week = await weekWithNotes(store, '2026-11-02', 'Gym with Theo.', 'Rhea texted.');
    const { respond } = namesRespond();
    const out = await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    expect(out).toMatchObject({ extracted: ['2026-11-02'], failed: [], stopped: false });
    expect(await statusOf(store, '2026-11-02')).toBe('extracted');
    const people = await store.listPeople();
    expect(people.map((p) => p.nickname).sort()).toEqual(['Chalk Bag', 'Quiet Storm']);
    const mentions = await store.mentionsForWeek(week.id);
    expect(mentions.every((m) => m.link.kind === 'linked' && people.some((p) => p.id === m.personId))).toBe(true);
  });

  it('re-extracts a reopened week, replacing its mentions and reusing the people it made', async () => {
    const store = await freshStore();
    const week = await weekWithNotes(store, '2026-11-02', 'Gym with Theo.');
    const { respond } = namesRespond();
    await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    await store.addNote(week.id, '2026-11-03', 'Theo again, and Devon.');
    expect(await statusOf(store, '2026-11-02')).toBe('pending');
    await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    expect(await statusOf(store, '2026-11-02')).toBe('extracted');
    expect((await store.listPeople()).map((p) => p.knownAs).sort()).toEqual(['Devon', 'Theo']);
    expect((await store.mentionsForWeek(week.id)).map((m) => m.label).sort()).toEqual(['Devon', 'Theo']);
  });

  it('leaves extracted weeks alone and handles every pending one, oldest first', async () => {
    const store = await freshStore();
    await weekWithNotes(store, '2026-11-02', 'Rhea.');
    await weekWithNotes(store, '2026-10-26', 'Theo.');
    const { respond, calls } = namesRespond();
    const first = await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    expect(first.extracted).toEqual(['2026-10-26', '2026-11-02']);
    const before = calls.length;
    const again = await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    expect(again.extracted).toEqual([]);
    expect(calls.length).toBe(before);
  });

  it('clears a week whose notes are all deleted and leaves it pending, without calling the model', async () => {
    const store = await freshStore();
    const week = await weekWithNotes(store, '2026-11-02', 'Theo.');
    const { respond, calls } = namesRespond();
    await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    const [note] = await store.notesForWeek(week.id);
    await store.removeNote(note.id);
    const before = calls.length;
    const out = await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    expect(calls.length).toBe(before);
    expect(out.empty).toEqual(['2026-11-02']);
    expect(await statusOf(store, '2026-11-02')).toBe('pending');
    expect(await store.mentionsForWeek(week.id)).toEqual([]);
  });

  it('keeps last week the latest extracted one when a new, empty week opens (rollover)', async () => {
    const store = await freshStore();
    await weekWithNotes(store, '2026-11-02', 'Theo.');
    const { respond } = namesRespond();
    await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    await store.upsertWeek('2026-11-09');
    await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    expect(await latestWeekStartsOn(store)).toBe('2026-11-02');
    expect(await statusOf(store, '2026-11-09')).toBe('pending');
  });

  it('never marks a week extracted from notes that changed while it ran; it reads them again', async () => {
    const store = await freshStore();
    const week = await weekWithNotes(store, '2026-11-02', 'Gym with Theo.');
    let edited = false;
    const { respond } = namesRespond({
      onCall: async (req) => {
        if (!edited && req.schema === DETECTION_SCHEMA) {
          edited = true;
          await store.addNote(week.id, '2026-11-04', 'And Rhea.');
        }
      },
    });
    const out = await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    expect(out.extracted).toEqual(['2026-11-02']);
    expect((await store.mentionsForWeek(week.id)).map((m) => m.label).sort()).toEqual(['Rhea', 'Theo']);
  });

  it('reports a guardrail refusal as blocked and a model error as model, marks the week failed, and keeps going', async () => {
    const store = await freshStore();
    await weekWithNotes(store, '2026-10-26', 'Marcus.');
    await weekWithNotes(store, '2026-11-02', 'Theo.');
    await weekWithNotes(store, '2026-11-09', 'Devon.');
    const { respond } = namesRespond({
      throwOn: (p) => (p.includes('Marcus') ? new ContentBlockedError('guardrailViolation', 'blocked') : p.includes('Devon') ? new RateLimitedError('slow down', null) : null),
    });
    const out = await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    expect(out.extracted).toEqual(['2026-11-02']);
    expect(out.failed).toEqual([
      { weekStartsOn: '2026-10-26', reason: 'blocked' },
      { weekStartsOn: '2026-11-09', reason: 'model' },
    ]);
    expect(await statusOf(store, '2026-10-26')).toBe('failed');
  });

  it('retries failed weeks only when asked', async () => {
    const store = await freshStore();
    await weekWithNotes(store, '2026-11-02', 'Theo.');
    let fail = true;
    const { respond } = namesRespond({ throwOn: () => (fail ? new RateLimitedError('slow', null) : null) });
    await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    fail = false;
    expect((await extractPendingWeeks(store, { respond, nicknameExamples: [] })).extracted).toEqual([]);
    expect((await extractPendingWeeks(store, { respond, nicknameExamples: [], includeFailed: true })).extracted).toEqual(['2026-11-02']);
  });

  it('skips a tooLong week on a retry run until its notes change, and still retries other failures (goodparts-b7nw)', async () => {
    const store = await freshStore();
    const long = await weekWithNotes(store, '2026-10-26', 'Marcus.');
    await weekWithNotes(store, '2026-11-02', 'Theo.');
    let theoFails = true;
    const { respond, calls } = namesRespond({
      throwOn: (p) => (p.includes('Marcus') ? new ContextSizeExceededError('too big') : p.includes('Theo') && theoFails ? new RateLimitedError('slow', null) : null),
    });
    const first = await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    expect(first.failed).toEqual([
      { weekStartsOn: '2026-10-26', reason: 'tooLong' },
      { weekStartsOn: '2026-11-02', reason: 'model' },
    ]);
    theoFails = false;
    calls.length = 0;
    const second = await extractPendingWeeks(store, { respond, nicknameExamples: [], includeFailed: true });
    expect(second.extracted).toEqual(['2026-11-02']);
    expect(second.failed).toEqual([]);
    expect(calls.some((c) => c.prompt.includes('Marcus'))).toBe(false);
    expect(await statusOf(store, '2026-10-26')).toBe('failed');
    // Its notes change: the week is pending again and is read.
    await store.addNote(long.id, '2026-10-27', 'Rhea.');
    calls.length = 0;
    const third = await extractPendingWeeks(store, { respond, nicknameExamples: [], includeFailed: true });
    expect(third.failed).toEqual([{ weekStartsOn: '2026-10-26', reason: 'tooLong' }]);
    expect(calls.some((c) => c.prompt.includes('Marcus'))).toBe(true);
  });

  it('stops between weeks when aborted, leaving the rest pending', async () => {
    const store = await freshStore();
    await weekWithNotes(store, '2026-10-26', 'Theo.');
    await weekWithNotes(store, '2026-11-02', 'Rhea.');
    const controller = new AbortController();
    const { respond } = namesRespond({ onCall: (req) => (req.schema === ENRICHMENT_SCHEMA ? controller.abort() : undefined) });
    const out = await extractPendingWeeks(store, { respond, nicknameExamples: [], signal: controller.signal });
    expect(out.stopped).toBe(true);
    expect(await statusOf(store, '2026-11-02')).toBe('pending');
  });

  it('stops inside a multi-chunk week when the signal fires: no further model call, the week left pending, later weeks not started (goodparts-sxxu)', async () => {
    const store = await freshStore();
    const pad = (name: string) => `${name} again. ${'Long day, long talk, nothing new. '.repeat(60)}`.slice(0, NOTE_MAX_CHARS);
    await weekWithNotes(store, '2026-10-26', pad('Rhea'), pad('Theo'), pad('Devon'), pad('Theo'), pad('Marcus'));
    await weekWithNotes(store, '2026-11-02', 'Marcus.');
    const controller = new AbortController();
    let detections = 0;
    let callsAfterAbort = 0;
    const { respond, calls } = namesRespond({
      throwOn: (p) => (p.length > 4500 ? new ContextSizeExceededError('too big') : null),
      onCall: (req) => {
        if (controller.signal.aborted) callsAfterAbort += 1;
        // The deadline lands after the first chunk is detected, with chunks still queued.
        if (req.schema === DETECTION_SCHEMA && ++detections === 1) controller.abort();
      },
    });
    const out = await extractPendingWeeks(store, { respond, nicknameExamples: [], signal: controller.signal });
    expect(out).toEqual({ extracted: [], failed: [], deferred: [], empty: [], cleared: [], stopped: true });
    expect(callsAfterAbort).toBe(0);
    expect(calls.length).toBeGreaterThan(0);
    expect(await statusOf(store, '2026-10-26')).toBe('pending');
    expect(await statusOf(store, '2026-11-02')).toBe('pending');
    expect(await store.listPeople()).toEqual([]);
  });

  it('keeps a week whose last model call was in flight when the signal fired: the extraction is complete, and only model work is forbidden', async () => {
    const store = await freshStore();
    await weekWithNotes(store, '2026-11-02', 'Rhea.');
    const controller = new AbortController();
    // A one-chunk week makes detection then enrichment; the resolution call never comes.
    const { respond, calls } = namesRespond({ onCall: (req) => (req.schema === ENRICHMENT_SCHEMA ? controller.abort() : undefined) });
    const out = await extractPendingWeeks(store, { respond, nicknameExamples: [], signal: controller.signal });
    expect(calls.map((c) => c.schema)).toEqual([DETECTION_SCHEMA, ENRICHMENT_SCHEMA]);
    expect(out.extracted).toEqual(['2026-11-02']);
    expect(out.stopped).toBe(false);
    expect(await statusOf(store, '2026-11-02')).toBe('extracted');
    expect((await store.listPeople()).map((p) => p.knownAs)).toEqual(['Rhea']);
  });

  it('lets an unexpected error through, so a bug is not reported as a model failure', async () => {
    const store = await freshStore();
    await weekWithNotes(store, '2026-11-02', 'Theo.');
    const { respond } = namesRespond({ throwOn: () => new TypeError('bug') });
    await expect(extractPendingWeeks(store, { respond, nicknameExamples: [] })).rejects.toThrow('bug');
    expect(await statusOf(store, '2026-11-02')).toBe('pending');
  });

  it('extracts a synthetic week too long for one model call, in pieces, keeping every note (goodparts-kzmx)', async () => {
    const store = await freshStore();
    const pad = (name: string) => `${name} again. ${'Long day, long talk, nothing new. '.repeat(60)}`.slice(0, NOTE_MAX_CHARS);
    const week = await weekWithNotes(store, '2026-11-02', pad('Rhea'), pad('Theo'), pad('Devon'), pad('Theo'), pad('Marcus'));
    const stored = (await store.notesForWeek(week.id)).map((n) => n.text);
    const { respond } = namesRespond({ throwOn: (p) => (p.length > 4500 ? new ContextSizeExceededError('too big') : null) });
    const out = await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    expect(out.extracted).toEqual(['2026-11-02']);
    expect((await store.listPeople()).map((p) => p.knownAs).sort()).toEqual(['Devon', 'Marcus', 'Rhea', 'Theo']);
    expect((await store.mentionsForWeek(week.id)).filter((m) => m.label === 'Theo')).toHaveLength(2);
    expect((await store.notesForWeek(week.id)).map((n) => n.text)).toEqual(stored);
  });

  it('fails a week the model cannot hold even one shortened note of, as tooLong (goodparts-kzmx)', async () => {
    const store = await freshStore();
    await weekWithNotes(store, '2026-11-02', 'Theo. '.repeat(300));
    const { respond } = namesRespond({ throwOn: () => new ContextSizeExceededError('too big') });
    const out = await extractPendingWeeks(store, { respond, nicknameExamples: [] });
    expect(out.failed).toEqual([{ weekStartsOn: '2026-11-02', reason: 'tooLong' }]);
    expect(await statusOf(store, '2026-11-02')).toBe('failed');
  });
});
