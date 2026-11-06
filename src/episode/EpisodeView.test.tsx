import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StoredEpisode } from '../store/roster-store';
import { Text } from 'react-native';
import { EpisodeView } from './EpisodeView';

const episode: StoredEpisode = { weekId: 'w', title: 'Spotter Season', text: 'Spotter Season\n\nYou had a week.\n\nStandings\n1. Deadlift Spotter, moved up', path: 'onDevice', writtenAt: '2026-11-03T00:00:00.000Z', inputs: [] };

describe('EpisodeView', () => {
  it('shows the progress label while working', () => {
    render(<EpisodeView state={{ status: 'working', phase: 'writing:onDevice' }} onRetry={() => {}} onShare={() => {}} />);
    expect(screen.getByText("Writing this week's episode on your phone")).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('shows the episode text and shares it as plain text', () => {
    const onShare = vi.fn();
    render(<EpisodeView state={{ status: 'ready', episode, source: 'written', fellBack: null }} onRetry={() => {}} onShare={onShare} />);
    expect(screen.getByText('Spotter Season')).toBeInTheDocument();
    expect(screen.getByText(/1\. Deadlift Spotter, moved up/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Share this week' }));
    expect(onShare).toHaveBeenCalledWith(episode.text);
  });

  it('offers a retry on failure and says what to do when there is no week yet', () => {
    const onRetry = vi.fn();
    render(<EpisodeView state={{ status: 'failed', message: 'model gone', errorName: 'Error' }} onRetry={onRetry} onShare={() => {}} />);
    expect(screen.getByText('model gone')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    render(<EpisodeView state={{ status: 'empty' }} onRetry={() => {}} onShare={() => {}} />);
    expect(screen.getByText(/No week to recap yet/)).toBeInTheDocument();
  });

  it('offers "Write a sample week" only when a handler is given, in the empty, ready and failed states', () => {
    const { unmount } = render(<EpisodeView state={{ status: 'empty' }} onRetry={() => {}} onShare={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Write a sample week' })).toBeNull();
    unmount();
    const onWriteSample = vi.fn();
    for (const state of [
      { status: 'empty' } as const,
      { status: 'ready', episode, source: 'written', fellBack: null } as const,
      { status: 'failed', message: 'model gone', errorName: 'Error' } as const,
    ]) {
      const r = render(<EpisodeView state={state} onRetry={() => {}} onShare={() => {}} onWriteSample={onWriteSample} />);
      fireEvent.click(screen.getByRole('button', { name: 'Write a sample week' }));
      r.unmount();
    }
    expect(onWriteSample).toHaveBeenCalledTimes(3);
  });

  it('keeps the footer mounted across every state, the working one included', () => {
    const footer = <Text>Voice eval panel</Text>;
    const { rerender } = render(<EpisodeView state={{ status: 'working', phase: 'reading' }} onRetry={() => {}} onShare={() => {}} footer={footer} />);
    expect(screen.getByText('Voice eval panel')).toBeInTheDocument();
    rerender(<EpisodeView state={{ status: 'empty' }} onRetry={() => {}} onShare={() => {}} footer={footer} />);
    expect(screen.getByText('Voice eval panel')).toBeInTheDocument();
    rerender(<EpisodeView state={{ status: 'failed', message: 'nope', errorName: 'Error' }} onRetry={() => {}} onShare={() => {}} footer={footer} />);
    expect(screen.getByText('Voice eval panel')).toBeInTheDocument();
  });

  it('shows the path, the fallback and the typed error only with diagnostics on', () => {
    const ready = { status: 'ready', episode, source: 'written', fellBack: 'PCC timed out' } as const;
    const quiet = render(<EpisodeView state={ready} onRetry={() => {}} onShare={() => {}} />);
    expect(screen.queryByText(/Written on/)).toBeNull();
    quiet.unmount();
    const loud = render(<EpisodeView state={ready} onRetry={() => {}} onShare={() => {}} diagnostics />);
    expect(screen.getByText('Written on your phone · fell back from Private Cloud Compute: PCC timed out · source: written')).toBeInTheDocument();
    loud.unmount();
    render(<EpisodeView state={{ status: 'ready', episode: { ...episode, path: 'privateCloudCompute' }, source: 'written', fellBack: null }} onRetry={() => {}} onShare={() => {}} diagnostics />);
    expect(screen.getByText('Written on Private Cloud Compute · no fallback · source: written')).toBeInTheDocument();
    render(<EpisodeView state={{ status: 'failed', message: 'quota reached', errorName: 'QuotaError' }} onRetry={() => {}} onShare={() => {}} diagnostics />);
    expect(screen.getByText('QuotaError: quota reached')).toBeInTheDocument();
  });
});
