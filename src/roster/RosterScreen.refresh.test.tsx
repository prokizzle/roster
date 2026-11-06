import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ROSTER } from '../copy';
import { createExtractionRunner } from '../extract/extraction-runner';
import { AppShell } from '../navigation/AppShell';
import type { Note } from '../store/notes';
import type { Mention, RosterStore, StoredPerson, Week } from '../store/roster-store';
import { sharedStore } from '../store/shared-store';

/**
 * Deleting a week's last note while that person's Roster detail is open (goodparts-5jwk): the
 * extraction run that clears the week's mentions reloads the detail, so its receipts no longer
 * show the deleted notes. An in-memory stand-in for the parts the screen and the runner touch.
 */

const theo: StoredPerson = { id: 'p1', knownAs: 'Theo', nickname: 'Deadlift Spotter', kind: 'roster', firstName: 'Theo', aliases: [], traits: [], pickedAt: null, archivedAt: null };
const week: Week = { id: 'w1', startsOn: '2026-11-02', status: 'extracted', extractedAt: '2026-11-03T20:00:00.000Z', revision: 1, failureReason: null };
const note: Note = { id: 'n1', weekId: 'w1', writtenOn: '2026-11-03', text: 'Gym with Theo.', createdAt: '2026-11-03T19:00:00.000Z', updatedAt: '2026-11-03T19:00:00.000Z' };
const mention: Mention = { id: 'm1', weekId: 'w1', personId: 'p1', label: 'Theo', relationship: '', context: 'Spotted the deadlifts.', valence: 0.5, link: { kind: 'linked', personId: 'p1' } };

const db = { weeks: [week], notes: [note], mentions: [mention], revision: 1 };

const store = {
  listPeople: async () => [{ ...theo }],
  listWeeks: async () => db.weeks,
  notesForWeek: async (weekId: string) => db.notes.filter((n) => n.weekId === weekId),
  mentionsForWeek: async (weekId: string) => db.mentions.filter((m) => m.weekId === weekId),
  historyFor: vi.fn(async (personId: string) =>
    db.mentions.filter((m) => m.personId === personId).map((m) => ({ mentionId: m.id, weekStartsOn: '2026-11-02', relationship: m.relationship, context: m.context })),
  ),
  weekRevision: async () => db.revision,
  async removeNote(noteId: string) {
    db.notes = db.notes.filter((n) => n.id !== noteId);
    db.revision += 1;
    db.weeks = db.weeks.map((w) => ({ ...w, status: 'pending' as const, revision: w.revision + 1 }));
  },
  async replaceMentions(weekId: string, mentions: readonly Mention[]) {
    db.mentions = [...db.mentions.filter((m) => m.weekId !== weekId), ...mentions];
  },
  deleteEpisode: async () => undefined,
  markWeekIfUnchanged: async () => true,
} as unknown as RosterStore & { removeNote(id: string): Promise<void>; historyFor: ReturnType<typeof vi.fn> };
const shared = sharedStore(
  async () => store,
  async () => undefined,
);

vi.mock('../store/app-store', () => ({ openAppStore: () => shared.open(), appStore: shared }));
vi.mock('../observability/sentry', () => ({ reportError: vi.fn() }));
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

const { RosterScreen } = await import('./RosterScreen');
const { appExtraction } = await import('../extract/app-extraction');

describe('RosterScreen after the last note of a week is deleted (goodparts-5jwk)', () => {
  it('reloads an open person detail, so the deleted week’s receipts go', async () => {
    const empty = () => <></>;
    render(<AppShell initialTab="roster" screens={{ notes: empty, roster: () => <RosterScreen />, episode: empty, settings: empty }} />);
    const row = await screen.findByRole('button', { name: 'Deadlift Spotter' });
    await act(async () => {
      fireEvent.click(row);
    });
    expect(await screen.findByText('Spotted the deadlifts.')).toBeInTheDocument();

    await store.removeNote('n1');
    await act(() => appExtraction.request());

    expect(await screen.findByText(ROSTER.noHistory)).toBeInTheDocument();
    expect(screen.queryByText('Spotted the deadlifts.')).toBeNull();
    await waitFor(() => expect(store.historyFor).toHaveBeenCalledTimes(2));
  });
});
