import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EPISODE_COPY, ROSTER } from '../copy';
import { AppShell } from '../navigation/AppShell';
import type { RosterStore, StoredEpisode, StoredPerson, Week } from '../store/roster-store';

/**
 * An Episode tab sitting in its empty state because no one in the week's cast has a nickname
 * (goodparts-5jwk): naming someone on the Roster tab, and undoing it, lets the mounted Episode tab
 * try again when it comes back on screen. The episode writer is stubbed to read the store's
 * nicknames: no nickname is an empty cast, as weeklyEpisode throws it.
 */

let theo: StoredPerson = { id: 'p1', knownAs: 'Theo', nickname: null, kind: 'roster', firstName: 'Theo', aliases: [], traits: [], pickedAt: null, archivedAt: null };
const week: Week = { id: 'w1', startsOn: '2026-11-02', status: 'extracted', extractedAt: '2026-11-03T20:00:00.000Z', revision: 1, failureReason: null };
const episode = (nickname: string): StoredEpisode => ({
  weekId: 'w1',
  title: 'Spotter Season',
  text: `Spotter Season\n\n${nickname} moved up.`,
  path: 'onDevice',
  writtenAt: '2026-11-03T21:00:00.000Z',
  inputs: [{ weekId: 'w1', revision: 1 }],
});

const store = {
  listPeople: async () => [{ ...theo }],
  listWeeks: async () => [week],
  historyFor: async () => [],
  renameNickname: async (_id: string, nickname: string) => {
    theo = { ...theo, nickname };
  },
  restoreNickname: async (_id: string, nickname: string | null) => {
    theo = { ...theo, nickname };
  },
} as unknown as RosterStore;

vi.mock('../store/app-store', () => ({ openAppStore: async () => store }));
vi.mock('../observability/sentry', () => ({ reportError: vi.fn() }));
vi.mock('../../modules/foundation-models/src', () => ({ availability: vi.fn(), quotaUsage: vi.fn(), respond: vi.fn() }));
vi.mock('../seed', () => ({ loadSeedPack: () => ({ nicknames: { examples: [] } }) }));
vi.mock('../extract/app-extraction', () => {
  const idle = { kind: 'idle', extractedRuns: 0 };
  return { appExtraction: { subscribe: () => () => undefined, getState: () => idle } };
});
const writer = vi.fn();
vi.mock('./weekly-episode', async (importOriginal) => {
  const real = await importOriginal<typeof import('./weekly-episode')>();
  return {
    ...real,
    weeklyEpisode: async (s: RosterStore, weekStartsOn: string) => {
      writer();
      const named = (await s.listPeople()).find((p) => p.nickname !== null);
      if (!named?.nickname) throw new real.EmptyCastError(weekStartsOn);
      return { episode: episode(named.nickname), source: 'written' as const };
    },
  };
});

const { EpisodeScreen } = await import('./EpisodeScreen');
const { RosterScreen } = await import('../roster/RosterScreen');

const tab = (name: string) => act(async () => fireEvent.click(screen.getByRole('tab', { name })));
const press = (name: string) => act(async () => fireEvent.click(screen.getByRole('button', { name })));

describe('EpisodeScreen after a rename (goodparts-5jwk)', () => {
  it('an empty Episode tab tries again after a rename, and after its undo', async () => {
    render(<AppShell initialTab="episode" screens={{ notes: () => <></>, roster: () => <RosterScreen />, episode: () => <EpisodeScreen />, settings: () => <></> }} />);
    expect(await screen.findByText(EPISODE_COPY.empty)).toBeInTheDocument();
    expect(writer).toHaveBeenCalledTimes(1);

    await tab('Roster');
    await press(ROSTER.unnamed);
    await press(ROSTER.rename);
    await act(async () => fireEvent.change(screen.getByLabelText(ROSTER.nicknameLabel), { target: { value: 'Deadlift Spotter' } }));
    await press(ROSTER.save);
    await tab('Episode');
    expect(await screen.findByText('Deadlift Spotter moved up.')).toBeInTheDocument();
    expect(writer).toHaveBeenCalledTimes(2);

    // Undo takes the nickname away: the episode on screen stays as written, and is not rewritten.
    await tab('Roster');
    await press(ROSTER.undo);
    await tab('Episode');
    expect(screen.getByText('Deadlift Spotter moved up.')).toBeInTheDocument();
    expect(writer).toHaveBeenCalledTimes(2);
  });
});
