import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DISCLOSURE, MODEL_UNAVAILABLE, noteCountRecap, READY, WELCOME } from '../copy';
import { ModelUnavailableView } from './ModelUnavailableView';
import { OnboardingFlow } from './OnboardingFlow';

const handlers = () => ({ onFinish: vi.fn(), onOpenSample: vi.fn(), onOpenSettings: vi.fn() });

describe('OnboardingFlow', () => {
  it('walks welcome, the disclosure, then "You\'re all set"', () => {
    const h = handlers();
    render(<OnboardingFlow model="available" {...h} />);
    expect(screen.getByRole('heading', { name: WELCOME.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: WELCOME.next }));
    for (const line of DISCLOSURE.bullets) expect(screen.getByText(line)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: DISCLOSURE.done }));
    expect(screen.getByRole('heading', { name: READY.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: READY.sample }));
    expect(h.onOpenSample).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: READY.firstNote }));
    expect(h.onFinish).toHaveBeenCalled();
  });

  it('waits for the model check after the disclosure', () => {
    render(<OnboardingFlow model="checking" initialStep="ready" {...handlers()} />);
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('without Apple Intelligence still offers a way in, Settings and the sample', () => {
    const h = handlers();
    render(<OnboardingFlow model="unavailable" initialStep="ready" {...h} />);
    expect(screen.getByRole('heading', { name: MODEL_UNAVAILABLE.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: MODEL_UNAVAILABLE.openSettings }));
    fireEvent.click(screen.getByRole('button', { name: MODEL_UNAVAILABLE.sample }));
    fireEvent.click(screen.getByRole('button', { name: READY.firstNote }));
    expect(h.onOpenSettings).toHaveBeenCalled();
    expect(h.onOpenSample).toHaveBeenCalled();
    expect(h.onFinish).toHaveBeenCalled();
  });
});

describe('ModelUnavailableView', () => {
  it('on the Episode tab has no first-note action and shows the recap only with a count', () => {
    const { rerender } = render(<ModelUnavailableView onOpenSettings={() => {}} onOpenSample={() => {}} />);
    expect(screen.queryByRole('button', { name: READY.firstNote })).toBeNull();
    expect(screen.queryByText(/This week:/)).toBeNull();
    rerender(<ModelUnavailableView onOpenSettings={() => {}} onOpenSample={() => {}} noteCount={1} />);
    expect(screen.getByText(noteCountRecap(1))).toBeInTheDocument();
  });

  it('counts notes in the recap', () => {
    expect(noteCountRecap(1)).toContain('1 note.');
    expect(noteCountRecap(3)).toContain('3 notes.');
  });
});
