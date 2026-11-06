import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppShell } from '../navigation/AppShell';
import type { StoredPerson } from '../store/roster-store';

const zorvath: StoredPerson = {
  id: 'a',
  knownAs: 'Zorvath the climber',
  kind: 'roster',
  nickname: 'the climber',
  firstName: 'Zorvath',
  traits: [],
  aliases: [],
  pickedAt: null,
  archivedAt: null,
};
const listPeople = vi.fn(async () => [zorvath]);
vi.mock('../store/app-store', () => ({ openAppStore: async () => ({ listPeople }) }));
vi.mock('../observability/sentry', () => ({ reportError: vi.fn() }));
vi.mock('../extract/app-extraction', () => {
  const idle = { kind: 'idle', extractedRuns: 0 };
  return { appExtraction: { subscribe: () => () => {}, getState: () => idle } };
});

const { RosterScreen } = await import('./RosterScreen');

describe('RosterScreen (goodparts-xc4g)', () => {
  it('loads from the app store when the Roster tab opens, by nickname only', async () => {
    const empty = () => <></>;
    render(<AppShell screens={{ notes: empty, roster: () => <RosterScreen />, episode: empty, settings: empty }} />);
    expect(listPeople).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Roster' }));
    });
    expect(await screen.findByRole('button', { name: 'the climber' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Zorvath/);
  });
});
