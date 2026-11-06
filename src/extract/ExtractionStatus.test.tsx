import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EXTRACTION_COPY } from './copy';
import { ExtractionStatus } from './ExtractionStatus';

describe('ExtractionStatus (goodparts-vj8u)', () => {
  it('shows nothing when idle', () => {
    const { container } = render(<ExtractionStatus state={{ kind: 'idle', extractedRuns: 0 }} onRetry={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows a spinner and the line while reading, with the week count when there are several', () => {
    const { rerender } = render(<ExtractionStatus state={{ kind: 'running', done: 0, total: 1, extractedRuns: 0 }} onRetry={vi.fn()} />);
    expect(screen.getByText(EXTRACTION_COPY.running)).toBeInTheDocument();
    rerender(<ExtractionStatus state={{ kind: 'running', done: 1, total: 3, extractedRuns: 0 }} onRetry={vi.fn()} />);
    expect(screen.getByText('Reading your notes. Week 2 of 3.')).toBeInTheDocument();
  });

  it.each([
    ['blocked', EXTRACTION_COPY.blocked],
    ['model', EXTRACTION_COPY.model],
    ['error', EXTRACTION_COPY.error],
  ] as const)('shows the %s failure with a Try again that retries', (reason, text) => {
    const onRetry = vi.fn();
    render(<ExtractionStatus state={{ kind: 'failed', reason, extractedRuns: 0 }} onRetry={onRetry} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: EXTRACTION_COPY.tryAgain }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('says a week is too long to read and offers no retry, since one would fail the same way (goodparts-kzmx)', () => {
    render(<ExtractionStatus state={{ kind: 'failed', reason: 'tooLong', extractedRuns: 0 }} onRetry={vi.fn()} />);
    expect(screen.getByText(EXTRACTION_COPY.tooLong)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
