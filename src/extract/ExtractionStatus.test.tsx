import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EXTRACTION_COPY } from './copy';
import { ExtractionStatus } from './ExtractionStatus';

const WEEK = '2026-11-09';
const PAST = '2026-10-26';

describe('ExtractionStatus (goodparts-vj8u)', () => {
  it('shows nothing when idle', () => {
    const { container } = render(<ExtractionStatus state={{ kind: 'idle', extractedRuns: 0 }} currentWeekStartsOn={WEEK} onRetry={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows a spinner and the line while reading, with the week count when there are several', () => {
    const { rerender } = render(<ExtractionStatus state={{ kind: 'running', done: 0, total: 1, extractedRuns: 0 }} currentWeekStartsOn={WEEK} onRetry={vi.fn()} />);
    expect(screen.getByText(EXTRACTION_COPY.running)).toBeInTheDocument();
    rerender(<ExtractionStatus state={{ kind: 'running', done: 1, total: 3, extractedRuns: 0 }} currentWeekStartsOn={WEEK} onRetry={vi.fn()} />);
    expect(screen.getByText('Reading your notes. Week 2 of 3.')).toBeInTheDocument();
  });

  it.each([
    ['blocked', EXTRACTION_COPY.blocked],
    ['model', EXTRACTION_COPY.model],
    ['error', EXTRACTION_COPY.error],
  ] as const)('shows the %s failure with a Try again that retries', (reason, text) => {
    const onRetry = vi.fn();
    render(<ExtractionStatus state={{ kind: 'failed', reason, weekStartsOn: reason === 'error' ? null : WEEK, extractedRuns: 0 }} currentWeekStartsOn={WEEK} onRetry={onRetry} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: EXTRACTION_COPY.tryAgain }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('says a week is too long to read and offers no retry, since one would fail the same way (goodparts-kzmx)', () => {
    render(<ExtractionStatus state={{ kind: 'failed', reason: 'tooLong', weekStartsOn: WEEK, extractedRuns: 0 }} currentWeekStartsOn={WEEK} onRetry={vi.fn()} />);
    expect(screen.getByText(EXTRACTION_COPY.tooLong)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('names a past tooLong week and promises no edit of this week\'s notes (goodparts-54ld)', () => {
    render(<ExtractionStatus state={{ kind: 'failed', reason: 'tooLong', weekStartsOn: PAST, extractedRuns: 1 }} currentWeekStartsOn={WEEK} onRetry={vi.fn()} />);
    const line = screen.getByText(EXTRACTION_COPY.pastWeek.tooLong(PAST));
    expect(line.textContent).toContain('the week of 26 October');
    expect(line.textContent).not.toMatch(/this week|shorten|delete|edit/i);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each(['blocked', 'model'] as const)('names a past %s week, still with Try again, and no edit promise (goodparts-54ld)', (reason) => {
    const onRetry = vi.fn();
    render(<ExtractionStatus state={{ kind: 'failed', reason, weekStartsOn: PAST, extractedRuns: 0 }} currentWeekStartsOn={WEEK} onRetry={onRetry} />);
    const line = screen.getByText(EXTRACTION_COPY.pastWeek[reason](PAST));
    expect(line.textContent).not.toMatch(/edit/i);
    fireEvent.click(screen.getByRole('button', { name: EXTRACTION_COPY.tryAgain }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('treats a failed week as past while the Notes tab has no week yet (goodparts-54ld)', () => {
    render(<ExtractionStatus state={{ kind: 'failed', reason: 'tooLong', weekStartsOn: WEEK, extractedRuns: 0 }} currentWeekStartsOn={null} onRetry={vi.fn()} />);
    expect(screen.getByText(EXTRACTION_COPY.pastWeek.tooLong(WEEK))).toBeInTheDocument();
  });
});
