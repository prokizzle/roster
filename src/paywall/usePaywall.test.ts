import { act, renderHook, waitFor } from '@testing-library/react';
import type { CustomerInfo, PurchasesOfferings, PurchasesPackage } from 'react-native-purchases';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const purchases = vi.hoisted(() => ({
  getOfferings: vi.fn(),
  checkTrialOrIntroductoryPriceEligibility: vi.fn(),
  purchasePackage: vi.fn(),
  restorePurchases: vi.fn(),
}));

vi.mock('react-native-purchases', () => ({ default: purchases }));

import { usePaywall } from './usePaywall';

function pkg(product: string, priceString: string, intro = false): PurchasesPackage {
  return { identifier: product, product: { identifier: product, priceString, introPrice: intro ? { price: 0 } : null } } as unknown as PurchasesPackage;
}
const monthly = pkg('roster_episodes_monthly', '$4.99');
const annual = pkg('roster_episodes_annual', '$29.99', true);
const eligible = { roster_episodes_annual: { status: 2, description: 'eligible' } };
const offerings = { all: {}, current: { availablePackages: [monthly, annual] } } as unknown as PurchasesOfferings;

function info(isActive: boolean | null): CustomerInfo {
  const active = isActive === null ? {} : { episodes: { isActive } };
  return { entitlements: { active, all: active } } as unknown as CustomerInfo;
}

describe('usePaywall', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    purchases.getOfferings.mockResolvedValue(offerings);
    purchases.checkTrialOrIntroductoryPriceEligibility.mockResolvedValue(eligible);
  });

  it('loads both packages, preselects annual, and never calls RevenueCat when purchases are off', async () => {
    const off = renderHook(() => usePaywall(false));
    expect(off.result.current.offerings).toEqual({ status: 'error' });
    expect(purchases.getOfferings).not.toHaveBeenCalled();

    const { result } = renderHook(() => usePaywall(true));
    expect(result.current.offerings).toEqual({ status: 'loading' });
    expect(result.current.selected).toBe('annual');
    await waitFor(() => expect(result.current.offerings).toEqual({ status: 'ready', packages: { monthly, annual }, trial: true }));
    expect(purchases.checkTrialOrIntroductoryPriceEligibility).toHaveBeenCalledWith(['roster_episodes_annual']);
  });

  it('drops the free-week promise when the account is ineligible or eligibility cannot be read', async () => {
    purchases.checkTrialOrIntroductoryPriceEligibility.mockResolvedValueOnce({ roster_episodes_annual: { status: 1, description: 'used' } });
    const lapsed = renderHook(() => usePaywall(true));
    await waitFor(() => expect(lapsed.result.current.offerings).toEqual({ status: 'ready', packages: { monthly, annual }, trial: false }));
    purchases.checkTrialOrIntroductoryPriceEligibility.mockRejectedValueOnce(new Error('offline'));
    const unknown = renderHook(() => usePaywall(true));
    await waitFor(() => expect(unknown.result.current.offerings).toEqual({ status: 'ready', packages: { monthly, annual }, trial: false }));
  });

  it('reports an error when offerings fail or lack a product, and reloads on retry', async () => {
    purchases.getOfferings.mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => usePaywall(true));
    await waitFor(() => expect(result.current.offerings).toEqual({ status: 'error' }));
    purchases.getOfferings.mockResolvedValueOnce({ all: {}, current: { availablePackages: [monthly] } });
    act(() => result.current.retry());
    expect(result.current.offerings).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current.offerings).toEqual({ status: 'error' }));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.offerings.status).toBe('ready'));
    expect(purchases.getOfferings).toHaveBeenCalledTimes(3);
  });

  it('buys the selected package and says nothing on success', async () => {
    purchases.purchasePackage.mockResolvedValue({ customerInfo: info(true), productIdentifier: 'roster_episodes_annual' });
    const { result } = renderHook(() => usePaywall(true));
    await waitFor(() => expect(result.current.offerings.status).toBe('ready'));
    act(() => result.current.select('monthly'));
    expect(result.current.selected).toBe('monthly');
    await act(async () => result.current.purchase());
    expect(purchases.purchasePackage).toHaveBeenCalledWith(monthly);
    expect(result.current.busy).toBe('idle');
    expect(result.current.notice).toBeNull();
  });

  it('is busy while a purchase is in flight and ignores a second tap', async () => {
    let resolve: (value: unknown) => void = () => {};
    purchases.purchasePackage.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = renderHook(() => usePaywall(true));
    await waitFor(() => expect(result.current.offerings.status).toBe('ready'));
    act(() => result.current.purchase());
    expect(result.current.busy).toBe('purchasing');
    act(() => result.current.purchase());
    act(() => result.current.restore());
    expect(purchases.purchasePackage).toHaveBeenCalledTimes(1);
    expect(purchases.restorePurchases).not.toHaveBeenCalled();
    await act(async () => resolve({ customerInfo: info(true), productIdentifier: 'roster_episodes_annual' }));
    expect(result.current.busy).toBe('idle');
  });

  it('says nothing when the person cancels, and reports a failed purchase otherwise', async () => {
    purchases.purchasePackage.mockRejectedValueOnce({ code: '1', userCancelled: true, message: 'cancelled' });
    const { result } = renderHook(() => usePaywall(true));
    await waitFor(() => expect(result.current.offerings.status).toBe('ready'));
    await act(async () => result.current.purchase());
    expect(result.current.notice).toBeNull();
    purchases.purchasePackage.mockRejectedValueOnce({ code: '2', userCancelled: false, message: 'store' });
    await act(async () => result.current.purchase());
    expect(result.current.notice).toBe('purchaseFailed');
    expect(result.current.busy).toBe('idle');
  });

  it('reports Ask to Buy as pending, not failed', async () => {
    purchases.purchasePackage.mockRejectedValueOnce({ code: '20', userCancelled: false, message: 'pending' });
    const { result } = renderHook(() => usePaywall(true));
    await waitFor(() => expect(result.current.offerings.status).toBe('ready'));
    await act(async () => result.current.purchase());
    expect(result.current.notice).toBe('purchasePending');
  });

  it('recovers when the SDK throws instead of rejecting', async () => {
    purchases.purchasePackage.mockImplementationOnce(() => {
      throw new TypeError('bridge');
    });
    const { result } = renderHook(() => usePaywall(true));
    await waitFor(() => expect(result.current.offerings.status).toBe('ready'));
    await act(async () => result.current.purchase());
    expect(result.current.busy).toBe('idle');
    expect(result.current.notice).toBe('purchaseFailed');
  });

  it('with purchases off, Restore reports a failed restore without calling the SDK', async () => {
    const { result } = renderHook(() => usePaywall(false));
    await act(async () => result.current.restore());
    expect(purchases.restorePurchases).not.toHaveBeenCalled();
    expect(result.current.notice).toBe('restoreFailed');
    expect(result.current.busy).toBe('idle');
  });

  it('does not purchase before the packages are loaded', async () => {
    purchases.getOfferings.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => usePaywall(true));
    await act(async () => result.current.purchase());
    expect(purchases.purchasePackage).not.toHaveBeenCalled();
    expect(result.current.notice).toBeNull();
  });

  it('restores: restored, nothing found, or failed; and restore works while offerings are broken', async () => {
    purchases.getOfferings.mockRejectedValue(new Error('offline'));
    purchases.restorePurchases.mockResolvedValueOnce(info(true));
    const { result } = renderHook(() => usePaywall(true));
    await waitFor(() => expect(result.current.offerings).toEqual({ status: 'error' }));
    await act(async () => result.current.restore());
    expect(result.current.notice).toBe('restored');

    purchases.restorePurchases.mockResolvedValueOnce(info(null));
    await act(async () => result.current.restore());
    expect(result.current.notice).toBe('nothingToRestore');

    purchases.restorePurchases.mockRejectedValueOnce(new Error('offline'));
    await act(async () => result.current.restore());
    expect(result.current.notice).toBe('restoreFailed');
    expect(result.current.busy).toBe('idle');
  });

  it('a new attempt clears the previous notice', async () => {
    purchases.restorePurchases.mockResolvedValueOnce(info(null));
    purchases.purchasePackage.mockRejectedValueOnce({ code: '1', userCancelled: true });
    const { result } = renderHook(() => usePaywall(true));
    await waitFor(() => expect(result.current.offerings.status).toBe('ready'));
    await act(async () => result.current.restore());
    expect(result.current.notice).toBe('nothingToRestore');
    await act(async () => result.current.purchase());
    expect(result.current.notice).toBeNull();
  });

  it('ignores results that land after unmount', async () => {
    let resolve: (value: CustomerInfo) => void = () => {};
    purchases.restorePurchases.mockReturnValue(new Promise<CustomerInfo>((r) => (resolve = r)));
    const { result, unmount } = renderHook(() => usePaywall(true));
    await waitFor(() => expect(result.current.offerings.status).toBe('ready'));
    act(() => result.current.restore());
    unmount();
    await act(async () => resolve(info(true)));
    expect(result.current.notice).toBeNull();
  });
});
