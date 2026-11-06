import { fireEvent, render, screen } from '@testing-library/react';
import type { PurchasesPackage } from 'react-native-purchases';
import { describe, expect, it, vi } from 'vitest';
import { PaywallView, type PaywallViewProps } from './PaywallView';

function pkg(product: string, priceString: string): PurchasesPackage {
  return { identifier: product, product: { identifier: product, priceString } } as unknown as PurchasesPackage;
}
const packages = { monthly: pkg('roster_episodes_monthly', '$4.99'), annual: pkg('roster_episodes_annual', '$29.99') };

function props(over: Partial<PaywallViewProps> = {}): PaywallViewProps {
  return {
    offerings: { status: 'ready', packages, trial: true },
    selected: 'annual',
    busy: 'idle',
    notice: null,
    onSelect: vi.fn(),
    onPurchase: vi.fn(),
    onRestore: vi.fn(),
    onRetry: vi.fn(),
    onNotNow: vi.fn(),
    onOpenLink: vi.fn(),
    ...over,
  };
}

describe('PaywallView', () => {
  it('shows the title, the body, both plans with store prices, annual preselected, and the legal line', () => {
    render(<PaywallView {...props()} />);
    expect(screen.getByRole('heading', { name: 'Babe. You need the episodes.' })).toBeInTheDocument();
    expect(screen.getByText(/Notes, roster and nicknames are free, because I'm generous\./)).toBeInTheDocument();
    const annual = screen.getByRole('radio', { name: 'Annual · $29.99 a year · first week free' });
    const monthly = screen.getByRole('radio', { name: 'Monthly · $4.99 a month' });
    expect(annual).toHaveAttribute('aria-checked', 'true');
    expect(monthly).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText(/payment is charged to your Apple Account when you confirm\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start my free week' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Not now. I'm in denial." })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restore Purchases' })).toBeInTheDocument();
  });

  it('selects a plan, and the primary button follows the selection', () => {
    const onSelect = vi.fn();
    const onPurchase = vi.fn();
    const { rerender } = render(<PaywallView {...props({ onSelect, onPurchase })} />);
    fireEvent.click(screen.getByRole('radio', { name: /Monthly/ }));
    expect(onSelect).toHaveBeenCalledWith('monthly');
    rerender(<PaywallView {...props({ selected: 'monthly', onSelect, onPurchase })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    expect(onPurchase).toHaveBeenCalledTimes(1);
  });

  it('wires Not now, Restore and the two links', () => {
    const p = props();
    render(<PaywallView {...p} />);
    fireEvent.click(screen.getByRole('button', { name: "Not now. I'm in denial." }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore Purchases' }));
    fireEvent.click(screen.getByRole('link', { name: 'Terms of Use' }));
    fireEvent.click(screen.getByRole('link', { name: 'Privacy Policy' }));
    expect(p.onNotNow).toHaveBeenCalledTimes(1);
    expect(p.onRestore).toHaveBeenCalledTimes(1);
    expect(p.onOpenLink).toHaveBeenNthCalledWith(1, 'terms');
    expect(p.onOpenLink).toHaveBeenNthCalledWith(2, 'privacy');
  });

  it('keeps Restore visible while prices load or fail, and offers a retry on failure', () => {
    const loading = render(<PaywallView {...props({ offerings: { status: 'loading' } })} />);
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restore Purchases' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start my free week' })).toBeNull();
    loading.unmount();
    const onRetry = vi.fn();
    render(<PaywallView {...props({ offerings: { status: 'error' }, onRetry })} />);
    expect(screen.getByText("The App Store won't give me prices. Rude.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Restore Purchases' })).toBeInTheDocument();
  });

  it('without the free week, the annual label and the primary button make no trial promise', () => {
    render(<PaywallView {...props({ offerings: { status: 'ready', packages, trial: false } })} />);
    expect(screen.getByRole('radio', { name: 'Annual · $29.99 a year' })).toBeInTheDocument();
    expect(screen.queryByText(/first week free/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Subscribe' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start my free week' })).toBeNull();
  });

  it('shows each notice', () => {
    const cases = {
      restored: 'Roster Episodes is back. Missed me?',
      nothingToRestore: 'Nothing to restore on this Apple Account, babe.',
      purchaseFailed: "That didn't go through, and you weren't charged. Breathe.",
      restoreFailed: 'The App Store is ignoring us. Try again.',
      purchasePending: "Waiting on the App Store's approval. The episodes unlock the second it goes through.",
    } as const;
    for (const [notice, text] of Object.entries(cases) as [keyof typeof cases, string][]) {
      const r = render(<PaywallView {...props({ notice })} />);
      expect(screen.getByRole('status')).toHaveTextContent(text);
      r.unmount();
    }
    render(<PaywallView {...props({ notice: null })} />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('disables the buttons and shows progress while purchasing or restoring', () => {
    const p = props({ busy: 'purchasing' });
    render(<PaywallView {...p} />);
    const primary = screen.getByRole('button', { name: 'Start my free week' });
    expect(primary).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(primary);
    fireEvent.click(screen.getByRole('button', { name: 'Restore Purchases' }));
    fireEvent.click(screen.getByRole('button', { name: "Not now. I'm in denial." }));
    expect(p.onPurchase).not.toHaveBeenCalled();
    expect(p.onRestore).not.toHaveBeenCalled();
    expect(p.onNotNow).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: "Not now. I'm in denial." })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });
});
