import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MODEL_UNAVAILABLE, noteCountRecap } from '../onboarding/copy';
import { localIsoDate, mondayOf } from './sample-week';

vi.mock('../store/app-store', () => ({
  openAppStore: vi.fn(async () => ({ listWeeks: async () => [{ id: 'w', startsOn: mondayOf(localIsoDate()) }], notesForWeek: async () => [{ id: 'a' }, { id: 'b' }] })),
}));
vi.mock('../../modules/foundation-models/src', () => ({ availability: vi.fn(), quotaUsage: vi.fn(), respond: vi.fn() }));
vi.mock('../seed', () => ({ loadSeedPack: vi.fn() }));

const { EpisodeScreen } = await import('./EpisodeScreen');

describe('EpisodeScreen', () => {
  it('waits while the model check runs', () => {
    render(<EpisodeScreen model="checking" onOpenSample={vi.fn()} onOpenSettings={vi.fn()} />);
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('shows the Apple Intelligence fallback instead of writing, with Settings and the sample', async () => {
    const onOpenSample = vi.fn();
    const onOpenSettings = vi.fn();
    render(<EpisodeScreen model="unavailable" onOpenSample={onOpenSample} onOpenSettings={onOpenSettings} />);
    expect(screen.getByRole('heading', { name: MODEL_UNAVAILABLE.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: MODEL_UNAVAILABLE.sample }));
    fireEvent.click(screen.getByRole('button', { name: MODEL_UNAVAILABLE.openSettings }));
    expect(onOpenSample).toHaveBeenCalled();
    expect(onOpenSettings).toHaveBeenCalled();
    expect(await screen.findByText(noteCountRecap(2))).toBeInTheDocument();
  });

  it('opens the shared store when the model is available', async () => {
    const { openAppStore } = await import('../store/app-store');
    render(<EpisodeScreen model="available" onOpenSample={vi.fn()} onOpenSettings={vi.fn()} />);
    expect(screen.getByText('Opening your roster')).toBeInTheDocument();
    await waitFor(() => expect(openAppStore).toHaveBeenCalled());
  });
});
