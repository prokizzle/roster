import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MODEL_UNAVAILABLE, noteCountRecap } from '../copy';
import { localIsoDate, mondayOf } from './sample-week';

vi.mock('../store/app-store', () => ({
  openAppStore: vi.fn(async () => ({ listWeeks: async () => [{ id: 'w', startsOn: mondayOf(localIsoDate()) }], notesForWeek: async () => [{ id: 'a' }, { id: 'b' }] })),
}));
vi.mock('../../modules/foundation-models/src', () => ({ availability: vi.fn(), quotaUsage: vi.fn(), respond: vi.fn() }));
vi.mock('../seed', () => ({ loadSeedPack: vi.fn() }));
vi.mock('../extract/app-extraction', () => {
  const idle = { kind: 'idle', extractedRuns: 0 };
  return { appExtraction: { subscribe: () => () => undefined, getState: () => idle } };
});

const { EpisodeScreen, EpisodeUnavailable } = await import('./EpisodeScreen');

describe('EpisodeScreen', () => {
  it('EpisodeUnavailable shows the Apple Intelligence fallback, with Settings, the sample and this week’s note count', async () => {
    const onOpenSample = vi.fn();
    const onOpenSettings = vi.fn();
    render(<EpisodeUnavailable onOpenSample={onOpenSample} onOpenSettings={onOpenSettings} />);
    expect(screen.getByRole('heading', { name: MODEL_UNAVAILABLE.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: MODEL_UNAVAILABLE.sample }));
    fireEvent.click(screen.getByRole('button', { name: MODEL_UNAVAILABLE.openSettings }));
    expect(onOpenSample).toHaveBeenCalled();
    expect(onOpenSettings).toHaveBeenCalled();
    expect(await screen.findByText(noteCountRecap(2))).toBeInTheDocument();
  });

  it('opens the shared store and writes the week', async () => {
    const { openAppStore } = await import('../store/app-store');
    render(<EpisodeScreen />);
    expect(screen.getByText('Pulling up your roster, babe')).toBeInTheDocument();
    await waitFor(() => expect(openAppStore).toHaveBeenCalled());
  });

  it('renders neither the sample-week action nor the voice eval panel without the TestFlight flag', async () => {
    delete process.env.EXPO_PUBLIC_ROSTER_SAMPLE_WEEK;
    render(<EpisodeScreen />);
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Run the voice eval' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Write a sample week' })).toBeNull();
  });
});
