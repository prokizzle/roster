import { EPISODE_COPY } from '../copy';
import type { Mention, RosterStore, StoredEpisode, Week } from '../store/roster-store';
import type { EpisodeProgress } from './path';
import { buildEpisodeInput } from './standings';
import { type WriteEpisodeDeps, writeEpisode } from './write-episode';

/**
 * The week's episode from the store (goodparts-0pp): the saved one when it exists, otherwise
 * written now from the structured roster and saved. Nothing read here leaves the phone.
 */

export type WeeklyProgress = 'reading' | EpisodeProgress;

export interface WeeklyEpisodeDeps extends Omit<WriteEpisodeDeps, 'onProgress'> {
  onProgress?(progress: WeeklyProgress): void;
}

export interface WeeklyEpisodeResult {
  episode: StoredEpisode;
  source: 'stored' | 'written';
  /** Set when written now: what the model did and whether PCC fell back. */
  path?: StoredEpisode['path'];
  fellBack?: string | null;
}

export class NoExtractedWeekError extends Error {
  constructor(weekStartsOn: string) {
    super(`no extracted week starts on ${weekStartsOn}`);
    this.name = 'NoExtractedWeekError';
  }
}

/** The week was extracted, but no roster person with a nickname came up in it; there is nothing to write. */
export class EmptyCastError extends Error {
  constructor(weekStartsOn: string) {
    super(`no cast with nicknames in the week starting ${weekStartsOn}`);
    this.name = 'EmptyCastError';
  }
}

export class EpisodeSaveError extends Error {
  constructor() {
    super(EPISODE_COPY.saveFailed);
    this.name = 'EpisodeSaveError';
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The ISO date seven days before `isoDate`. */
export function weekBefore(isoDate: string): string {
  return new Date(new Date(`${isoDate}T00:00:00Z`).getTime() - 7 * DAY_MS).toISOString().slice(0, 10);
}

export async function weeklyEpisode(store: RosterStore, weekStartsOn: string, deps: WeeklyEpisodeDeps): Promise<WeeklyEpisodeResult> {
  deps.onProgress?.('reading');
  // Only extracted weeks count: a pending row exists from the moment extraction starts.
  const weeks = (await store.listWeeks()).filter((w) => w.status === 'extracted');
  const week = weeks.find((w) => w.startsOn === weekStartsOn);
  if (!week) throw new NoExtractedWeekError(weekStartsOn);
  // A stored episode is reused unless the week was extracted again after it was written.
  const stored = await store.episodeForWeek(week.id);
  if (stored && !(week.extractedAt !== null && week.extractedAt > stored.writtenAt)) return { episode: stored, source: 'stored' };

  const people = await store.listPeople();
  const mentionsOf = (w: Week): Promise<Mention[]> => store.mentionsForWeek(w.id);
  const thisWeek = await mentionsOf(week);
  // Last week is the calendar week before, which may have no row; every older extracted week is "earlier".
  const previous = weeks.find((w) => w.startsOn === weekBefore(weekStartsOn));
  const lastWeek = previous ? await mentionsOf(previous) : null;
  const earlierWeeks = await Promise.all(weeks.filter((w) => w.startsOn < weekStartsOn && w !== previous).map(mentionsOf));
  const input = buildEpisodeInput({ weekStartsOn, people, thisWeek, lastWeek, earlierWeeks });
  if (input.cast.length === 0) throw new EmptyCastError(weekStartsOn);

  const written = await writeEpisode(input, people, deps);
  await store.saveEpisode(week.id, { title: written.title, text: written.text, path: written.path });
  const episode = await store.episodeForWeek(week.id);
  if (!episode) throw new EpisodeSaveError();
  return { episode, source: 'written', path: written.path, fellBack: written.fellBack };
}
