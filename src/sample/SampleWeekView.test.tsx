import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SAMPLE } from '../onboarding/copy';
import { SAMPLE_EPISODE } from './sample-episode';
import { SampleWeekView } from './SampleWeekView';

describe('SampleWeekView', () => {
  it('labels itself as a sample, shows the episode and the cast, and closes', () => {
    const onClose = vi.fn();
    render(<SampleWeekView onClose={onClose} />);
    expect(screen.getByText(SAMPLE.banner)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: SAMPLE_EPISODE.title })).toBeInTheDocument();
    expect(screen.getByText(/^Deadlift Spotter skips Tuesday.*1\. Deadlift Spotter, holding/s)).toBeInTheDocument();
    expect(screen.getAllByText(SAMPLE_EPISODE.title)).toHaveLength(1);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Spreadsheet Queen')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: SAMPLE.close }));
    expect(onClose).toHaveBeenCalled();
  });
});
