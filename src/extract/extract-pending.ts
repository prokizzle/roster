import { ContentBlockedError, FoundationModelsError } from '../../modules/foundation-models/src/errors';
import { weekNotesText } from '../store/notes';
import type { NewMention, RosterStore, Week } from '../store/roster-store';
import { type ExtractDeps, extractWeek, type WeekExtraction } from './extract-week';

/**
 * Runs extraction over every week whose notes changed since it was last read (goodparts-vj8u).
 * A note change sets the week back to pending and bumps its revision (store migration 4), so the
 * current week re-extracts after every save. A week is marked extracted only at the revision its
 * notes were read at: a note saved while the model ran leaves it pending, and it is read again.
 *
 * The writes are not one transaction (the shared connection has none). They converge instead:
 * the week stays pending until the final conditional mark, so an interrupted run is redone.
 */

/** Why a week failed, for the visible state: a guardrail or refusal, or any other model error. */
export type FailureReason = 'blocked' | 'model';

export interface WeekFailure {
  weekStartsOn: string;
  reason: FailureReason;
}

export interface PendingRunSummary {
  /** Start dates of the weeks marked extracted, oldest first. */
  extracted: string[];
  failed: WeekFailure[];
  /** Weeks whose notes kept changing; still pending for the next run. */
  deferred: string[];
  /** Weeks with no notes: mentions cleared, left pending, never shown as an episode. */
  empty: string[];
  /** True when the signal stopped the run before every week was handled. */
  stopped: boolean;
}

export interface PendingDeps extends ExtractDeps {
  /** Aborts between weeks; the nightly task's expiry and app teardown use it. */
  signal?: AbortSignal;
  /** Also retry weeks that failed before (a "Try again", or the nightly run). */
  includeFailed?: boolean;
  /** Called before each week, with how many are done and how many there are. */
  onProgress?: (done: number, total: number) => void;
}

/** Reads of a week whose notes change mid-run, before it is left pending for the next run. */
export const MAX_ATTEMPTS_PER_WEEK = 3;

type WeekOutcome = { kind: 'extracted' } | { kind: 'failed'; reason: FailureReason } | { kind: 'deferred' } | { kind: 'empty' };

/** The extraction's mentions, with each new person stored and linked to their new row. */
export async function persistWeekExtraction(
  store: RosterStore,
  weekId: string,
  revision: number,
  extraction: Pick<WeekExtraction, 'mentions' | 'newPeople'>,
): Promise<boolean> {
  const newIds: string[] = [];
  for (const person of extraction.newPeople) newIds.push((await store.addPerson(person)).id);
  const mentions: NewMention[] = extraction.mentions.map(({ newPersonIndex, ...m }) => {
    const personId = newPersonIndex === undefined ? undefined : newIds[newPersonIndex];
    return personId === undefined ? m : { ...m, link: { kind: 'linked', personId } };
  });
  await store.replaceMentions(weekId, mentions);
  return store.markWeekIfUnchanged(weekId, revision, 'extracted');
}

const failureReason = (error: unknown): FailureReason | null => {
  if (error instanceof ContentBlockedError) return 'blocked';
  if (error instanceof FoundationModelsError) return 'model';
  return null;
};

async function extractOnce(store: RosterStore, week: Week, deps: PendingDeps): Promise<WeekOutcome | 'changed'> {
  const revision = await store.weekRevision(week.id);
  const text = weekNotesText(await store.notesForWeek(week.id));
  if (text.length === 0) {
    // A week with no notes (just opened, or its last note deleted) loses its mentions but stays
    // pending: marked extracted, it would become the latest week and hide the last real episode.
    await store.replaceMentions(week.id, []);
    return { kind: 'empty' };
  }
  let extraction: WeekExtraction;
  try {
    extraction = await extractWeek(text, await store.listPeople(), deps);
  } catch (error) {
    const reason = failureReason(error);
    if (reason === null) throw error;
    return (await store.markWeekIfUnchanged(week.id, revision, 'failed')) ? { kind: 'failed', reason } : 'changed';
  }
  // Notes saved while the model ran: read them again rather than store people from stale text.
  if ((await store.weekRevision(week.id)) !== revision) return 'changed';
  return (await persistWeekExtraction(store, week.id, revision, extraction)) ? { kind: 'extracted' } : 'changed';
}

async function extractOneWeek(store: RosterStore, week: Week, deps: PendingDeps): Promise<WeekOutcome> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_WEEK; attempt++) {
    const outcome = await extractOnce(store, week, deps);
    if (outcome !== 'changed') return outcome;
  }
  return { kind: 'deferred' };
}

export async function extractPendingWeeks(store: RosterStore, deps: PendingDeps): Promise<PendingRunSummary> {
  const wanted = (w: Week) => w.status === 'pending' || (deps.includeFailed === true && w.status === 'failed');
  const weeks = (await store.listWeeks()).filter(wanted).sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const summary: PendingRunSummary = { extracted: [], failed: [], deferred: [], empty: [], stopped: false };
  for (const [done, week] of weeks.entries()) {
    if (deps.signal?.aborted) return { ...summary, stopped: true };
    deps.onProgress?.(done, weeks.length);
    const outcome = await extractOneWeek(store, week, deps);
    if (outcome.kind === 'extracted') summary.extracted.push(week.startsOn);
    else if (outcome.kind === 'failed') summary.failed.push({ weekStartsOn: week.startsOn, reason: outcome.reason });
    else if (outcome.kind === 'empty') summary.empty.push(week.startsOn);
    else summary.deferred.push(week.startsOn);
  }
  return summary;
}
