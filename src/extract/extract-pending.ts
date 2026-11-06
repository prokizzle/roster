import { ContentBlockedError, FoundationModelsError } from '../../modules/foundation-models/src/errors';
import type { NewMention, RosterStore, Week, WeekFailureReason } from '../store/roster-store';
import { ExtractionStoppedError, extractNotes, WeekTooLongError } from './chunked';
import type { ExtractDeps, WeekExtraction } from './extract-week';

/**
 * Runs extraction over every week whose notes changed since it was last read (goodparts-vj8u).
 * A note change sets the week back to pending and bumps its revision (store migration 4), so the
 * current week re-extracts after every save. A week is marked extracted only at the revision its
 * notes were read at: a note saved while the model ran leaves it pending, and it is read again.
 *
 * The writes are not one transaction (the shared connection has none). They converge instead:
 * the week stays pending until the final conditional mark, so an interrupted run is redone.
 */

/**
 * Why a week failed, for the visible state: a guardrail or refusal, a week the model cannot hold
 * even in pieces (goodparts-kzmx), or any other model error. Stored with the week (goodparts-b7nw).
 */
export type FailureReason = WeekFailureReason;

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
  /**
   * The empty weeks that still had mentions, so the roster changed: a week whose last note was
   * deleted (goodparts-tyaw). A week that was always empty, such as a fresh rollover, is not here.
   */
  cleared: string[];
  /** True when the signal stopped the run before every week was handled. */
  stopped: boolean;
}

export interface PendingDeps extends ExtractDeps {
  /**
   * Stops the run: between weeks, and inside a week before the next model call (goodparts-sxxu),
   * which leaves that week pending. The nightly task's expiry and deadline and app teardown use it.
   */
  signal?: AbortSignal;
  /**
   * Also retry weeks that failed before (a "Try again", or the nightly run), except a week too
   * long to read: a retry of the same notes would split and shorten them again to the same end
   * (goodparts-b7nw). Editing its notes sets it pending, and then it is read like any other.
   */
  includeFailed?: boolean;
  /** Called before each week, with how many are done and how many there are. */
  onProgress?: (done: number, total: number) => void;
  /**
   * Called as soon as a week is extracted or cleared, so a run that throws on a later week still
   * reports the changes it made (goodparts-tyaw). The summary carries the same weeks when the run
   * completes.
   */
  onChange?: (weekStartsOn: string) => void;
}

/** Reads of a week whose notes change mid-run, before it is left pending for the next run. */
export const MAX_ATTEMPTS_PER_WEEK = 3;

type WeekOutcome =
  | { kind: 'extracted' }
  | { kind: 'failed'; reason: FailureReason }
  | { kind: 'deferred' }
  | { kind: 'empty'; cleared: boolean }
  /** The signal fired mid-week; nothing was written and the week stays pending. */
  | { kind: 'stopped' };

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
  if (error instanceof WeekTooLongError) return 'tooLong';
  if (error instanceof FoundationModelsError) return 'model';
  return null;
};

async function extractOnce(store: RosterStore, week: Week, deps: PendingDeps): Promise<WeekOutcome | 'changed'> {
  const revision = await store.weekRevision(week.id);
  const notes = await store.notesForWeek(week.id);
  if (notes.length === 0) {
    // A week with no notes (just opened, or its last note deleted) loses its mentions but stays
    // pending: marked extracted, it would become the latest week and hide the last real episode.
    // When it had mentions, its episode was written from notes that are gone, and goes with them.
    // Episode first: the mentions are what makes the next run redo both if this one is cut short.
    // An episode with no mentions is such a cut-short cleanup, and clears too.
    const hadMentions = (await store.mentionsForWeek(week.id)).length > 0;
    const cleared = hadMentions || (await store.episodeForWeek(week.id)) !== null;
    if (!cleared) return { kind: 'empty', cleared };
    await store.deleteEpisode(week.id);
    // Reported here, not after the loop's bookkeeping: the roster has changed once the episode
    // is gone, whether or not the mentions clear gets to finish.
    deps.onChange?.(week.startsOn);
    await store.replaceMentions(week.id, []);
    return { kind: 'empty', cleared };
  }
  let extraction: WeekExtraction;
  try {
    // In chunks the on-device context window can hold; the stored notes are never changed.
    extraction = await extractNotes(notes, await store.listPeople(), deps);
  } catch (error) {
    if (error instanceof ExtractionStoppedError) return { kind: 'stopped' };
    const reason = failureReason(error);
    if (reason === null) throw error;
    return (await store.markWeekIfUnchanged(week.id, revision, 'failed', reason)) ? { kind: 'failed', reason } : 'changed';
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
  const retryable = (w: Week) => w.status === 'failed' && w.failureReason !== 'tooLong';
  const wanted = (w: Week) => w.status === 'pending' || (deps.includeFailed === true && retryable(w));
  const weeks = (await store.listWeeks()).filter(wanted).sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const summary: PendingRunSummary = { extracted: [], failed: [], deferred: [], empty: [], cleared: [], stopped: false };
  for (const [done, week] of weeks.entries()) {
    if (deps.signal?.aborted) return { ...summary, stopped: true };
    deps.onProgress?.(done, weeks.length);
    const outcome = await extractOneWeek(store, week, deps);
    if (outcome.kind === 'stopped') return { ...summary, stopped: true };
    if (outcome.kind === 'extracted') {
      summary.extracted.push(week.startsOn);
      deps.onChange?.(week.startsOn);
    } else if (outcome.kind === 'failed') summary.failed.push({ weekStartsOn: week.startsOn, reason: outcome.reason });
    else if (outcome.kind === 'empty') {
      summary.empty.push(week.startsOn);
      if (outcome.cleared) summary.cleared.push(week.startsOn);
    } else summary.deferred.push(week.startsOn);
  }
  return summary;
}
