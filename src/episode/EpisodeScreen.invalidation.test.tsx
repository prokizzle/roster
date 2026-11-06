import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createExtractionRunner } from '../extract/extraction-runner';
import type { Note } from '../store/notes';
import type { Mention, RosterStore, StoredEpisode, StoredPerson, Week } from '../store/roster-store';
import { sharedStore } from '../store/shared-store';

/**
 * Deleting a week's last note while the Episode tab is mounted (goodparts-tyaw): the extraction
 * run that clears the week's mentions invalidates the tab, which drops the stale episode and its
 * share instead of keeping the deleted notes' story on screen. The store is an in-memory stand-in
 * for the parts the screen and the runner touch; the SQL store's own tests cover the queries.
 */

const theo: StoredPerson = { id: 'p1', knownAs: 'Theo', nickname: 'Deadlift Spotter', kind: 'roster', firstName: 'Theo', aliases: [], traits: [], pickedAt: null, archivedAt: null };
const week: Week = { id: 'w1', startsOn: '2026-11-02', status: 'extracted', extractedAt: '2026-11-03T20:00:00.000Z', revision: 1, failureReason: null };
const note: Note = { id: 'n1', weekId: 'w1', writtenOn: '2026-11-03', text: 'Gym with Theo.', createdAt: '2026-11-03T19:00:00.000Z', updatedAt: '2026-11-03T19:00:00.000Z' };
const mention: Mention = { id: 'm1', weekId: 'w1', personId: 'p1', label: 'Theo', relationship: '', context: 'gym', valence: 0.5, link: { kind: 'linked', personId: 'p1' } };
const episode: StoredEpisode = { weekId: 'w1', title: 'Spotter Season', text: 'Spotter Season\n\nDeadlift Spotter moved up.', path: 'onDevice', writtenAt: '2026-11-03T21:00:00.000Z', inputs: [{ weekId: 'w1', revision: 1 }] };

const db = { weeks: [week], notes: [note], mentions: [mention], episodes: [episode], revision: 1 };

const store = {
  listPeople: async () => [theo],
  listWeeks: async () => db.weeks,
  notesForWeek: async (weekId: string) => db.notes.filter((n) => n.weekId === weekId),
  mentionsForWeek: async (weekId: string) => db.mentions.filter((m) => m.weekId === weekId),
  episodeForWeek: async (weekId: string) => db.episodes.find((e) => e.weekId === weekId) ?? null,
  weekRevision: async () => db.revision,
  async removeNote(noteId: string) {
    db.notes = db.notes.filter((n) => n.id !== noteId);
    db.revision += 1;
    db.weeks = db.weeks.map((w) => ({ ...w, status: 'pending' as const, revision: w.revision + 1 }));
  },
  async replaceMentions(weekId: string, mentions: readonly Mention[]) {
    db.mentions = [...db.mentions.filter((m) => m.weekId !== weekId), ...mentions];
  },
  async deleteEpisode(weekId: string) {
    db.episodes = db.episodes.filter((e) => e.weekId !== weekId);
  },
  markWeekIfUnchanged: async () => true,
} as unknown as RosterStore;
const shared = sharedStore(
  async () => store,
  async () => undefined,
);

vi.mock('../store/app-store', () => ({ openAppStore: () => shared.open(), appStore: shared }));
vi.mock('../../modules/foundation-models/src', () => ({
  availability: vi.fn(async () => ({ status: 'available' })),
  quotaUsage: vi.fn(async () => ({ status: 'entitlementMissing' })),
  respond: vi.fn(),
}));
vi.mock('../seed', () => ({ loadSeedPack: () => ({ nicknames: { examples: [] } }) }));
vi.mock('../extract/app-extraction', () => ({
  appExtraction: createExtractionRunner({
    store: shared,
    respond: vi.fn(),
    availability: async () => ({ status: 'available' }),
    nicknameExamples: () => [],
    reportError: (error) => {
      throw error;
    },
  }),
}));

const { EpisodeScreen } = await import('./EpisodeScreen');
const { appExtraction } = await import('../extract/app-extraction');

describe('EpisodeScreen after the last note of a week is deleted (goodparts-tyaw)', () => {
  it('drops the stored episode and its share once extraction clears the week', async () => {
    render(<EpisodeScreen />);
    expect(await screen.findByRole('button', { name: 'Share this week' })).toBeInTheDocument();
    expect(screen.getByText('Deadlift Spotter moved up.')).toBeInTheDocument();

    await store.removeNote('n1');
    await act(() => appExtraction.request());

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Share this week' })).toBeNull());
    expect(screen.queryByText('Deadlift Spotter moved up.')).toBeNull();
    expect(appExtraction.getState()).toEqual({ kind: 'idle', extractedRuns: 1 });
    expect(await store.episodeForWeek('w1')).toBeNull();
  });
});
