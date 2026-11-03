import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StoredEpisode } from '../store/roster-store';
import { EpisodeView } from './EpisodeView';

const episode: StoredEpisode = { weekId: 'w', title: 'Spotter Season', text: 'Spotter Season\n\nYou had a week.\n\nStandings\n1. Deadlift Spotter, moved up', path: 'onDevice', writtenAt: '2026-11-03T00:00:00.000Z' };

describe('EpisodeView', () => {
  it('shows the progress label while working', () => {
    render(<EpisodeView state={{ status: 'working', phase: 'writing:onDevice' }} onRetry={() => {}} onShare={() => {}} />);
    expect(screen.getByText('Writing this week’s episode on your phone')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('shows the episode text and shares it as plain text', () => {
    const onShare = vi.fn();
    render(<EpisodeView state={{ status: 'ready', episode, source: 'written' }} onRetry={() => {}} onShare={onShare} />);
    expect(screen.getByText('Spotter Season')).toBeInTheDocument();
    expect(screen.getByText(/1\. Deadlift Spotter, moved up/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Share this week' }));
    expect(onShare).toHaveBeenCalledWith(episode.text);
  });

  it('offers a retry on failure and says what to do when there is no week yet', () => {
    const onRetry = vi.fn();
    render(<EpisodeView state={{ status: 'failed', message: 'model gone' }} onRetry={onRetry} onShare={() => {}} />);
    expect(screen.getByText('model gone')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    render(<EpisodeView state={{ status: 'empty' }} onRetry={() => {}} onShare={() => {}} />);
    expect(screen.getByText(/No week to recap yet/)).toBeInTheDocument();
  });
});
