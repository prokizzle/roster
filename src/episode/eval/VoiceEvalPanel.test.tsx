import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { formatVoiceEvalReport, type VoiceEvalReport } from './voice-eval';
import { VoiceEvalPanel } from './VoiceEvalPanel';

const report: VoiceEvalReport = {
  weeks: 12,
  refusals: 2,
  refusalRate: 2 / 12,
  errors: 0,
  voiceIssues: 1,
  forbiddenTermHits: 0,
  results: [{ week: 'Two steady, one new', outcome: 'written', path: 'onDevice', text: 'A Week, Babe\n\nYou had a week.', issues: ['profanity: ass'], seconds: 8.2 }],
};

describe('VoiceEvalPanel', () => {
  it('runs the eval on tap, shows the progress, then the summary line and a share button for the report', async () => {
    let tick: (done: number, total: number) => void = () => {};
    const run = vi.fn(async (onWeek: (done: number, total: number) => void) => {
      tick = onWeek;
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      tick(3, 12);
      return report;
    });
    const share = vi.fn();
    render(<VoiceEvalPanel run={run} share={share} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run the voice eval' }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/^Voice eval: 12 weeks, 2 refusals \(17%\), 0 errors, 1 voice issues, 0 forbidden terms$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Share the report' }));
    expect(share).toHaveBeenCalledWith(formatVoiceEvalReport(report));
  });

  it('disables the button while running and shows the week in progress', async () => {
    let finish: (r: VoiceEvalReport) => void = () => {};
    const run = vi.fn((onWeek: (done: number, total: number) => void) => {
      onWeek(4, 12);
      return new Promise<VoiceEvalReport>((resolve) => {
        finish = resolve;
      });
    });
    render(<VoiceEvalPanel run={run} share={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run the voice eval' }));
    expect(await screen.findByText('Running the voice eval. Week 5 of 12.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run the voice eval' })).toHaveAttribute('aria-disabled', 'true');
    finish(report);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Run the voice eval' })).not.toHaveAttribute('aria-disabled', 'true'));
  });

  it('says so when the run itself throws, and can be tried again', async () => {
    const run = vi.fn(async () => {
      throw new Error('bridge');
    });
    render(<VoiceEvalPanel run={run} share={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run the voice eval' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("The eval didn't finish. Try again.");
    expect(screen.getByRole('button', { name: 'Run the voice eval' })).not.toHaveAttribute('aria-disabled', 'true');
  });
});
