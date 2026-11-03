import { act, renderHook, waitFor } from '@testing-library/react';
import type { CustomerInfo } from 'react-native-purchases';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const purchases = vi.hoisted(() => ({
  getCustomerInfo: vi.fn(),
  addCustomerInfoUpdateListener: vi.fn(),
  removeCustomerInfoUpdateListener: vi.fn(),
}));

vi.mock('react-native-purchases', () => ({ default: purchases }));

import { useEpisodesEntitlement } from './useEpisodesEntitlement';

function info(isActive: boolean | null): CustomerInfo {
  const active = isActive === null ? {} : { episodes: { isActive } };
  return { entitlements: { active, all: active } } as unknown as CustomerInfo;
}

function lastListener(): (info: CustomerInfo) => void {
  const calls = purchases.addCustomerInfoUpdateListener.mock.calls;
  return calls[calls.length - 1][0];
}

describe('useEpisodesEntitlement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('is unavailable and locked when purchases are off, and never calls RevenueCat', () => {
    const { result } = renderHook(() => useEpisodesEntitlement(false));
    expect(result.current).toEqual({ status: 'unavailable', entitled: false });
    expect(purchases.getCustomerInfo).not.toHaveBeenCalled();
    expect(purchases.addCustomerInfoUpdateListener).not.toHaveBeenCalled();
  });

  it('starts locked while loading, then unlocks for an active entitlement', async () => {
    purchases.getCustomerInfo.mockResolvedValue(info(true));
    const { result } = renderHook(() => useEpisodesEntitlement(true));
    expect(result.current).toEqual({ status: 'loading', entitled: false });
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', entitled: true }));
  });

  it('stays locked with no entitlement', async () => {
    purchases.getCustomerInfo.mockResolvedValue(info(null));
    const { result } = renderHook(() => useEpisodesEntitlement(true));
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', entitled: false }));
  });

  it('follows updates: a purchase unlocks, an expiry locks again', async () => {
    purchases.getCustomerInfo.mockResolvedValue(info(null));
    const { result } = renderHook(() => useEpisodesEntitlement(true));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    act(() => lastListener()(info(true)));
    expect(result.current).toEqual({ status: 'ready', entitled: true });

    act(() => lastListener()(info(false)));
    expect(result.current).toEqual({ status: 'ready', entitled: false });
  });

  it('reports an error and stays locked when CustomerInfo cannot be read', async () => {
    purchases.getCustomerInfo.mockRejectedValue(new Error('network'));
    const { result } = renderHook(() => useEpisodesEntitlement(true));
    await waitFor(() => expect(result.current).toEqual({ status: 'error', entitled: false }));
  });

  it('removes its listener on unmount and ignores late results', async () => {
    let resolve: (value: CustomerInfo) => void = () => {};
    purchases.getCustomerInfo.mockReturnValue(new Promise<CustomerInfo>((r) => (resolve = r)));
    const { result, unmount } = renderHook(() => useEpisodesEntitlement(true));
    const listener = lastListener();
    unmount();
    expect(purchases.removeCustomerInfoUpdateListener).toHaveBeenCalledWith(listener);
    await act(async () => resolve(info(true)));
    listener(info(true));
    expect(result.current).toEqual({ status: 'loading', entitled: false });
  });

  it('ignores a late error after unmount', async () => {
    let reject: (reason: Error) => void = () => {};
    purchases.getCustomerInfo.mockReturnValue(new Promise<CustomerInfo>((_, r) => (reject = r)));
    const { result, unmount } = renderHook(() => useEpisodesEntitlement(true));
    unmount();
    await act(async () => reject(new Error('late')));
    expect(result.current).toEqual({ status: 'loading', entitled: false });
  });

  it('turns unavailable when purchases are switched off', async () => {
    purchases.getCustomerInfo.mockResolvedValue(info(true));
    const { result, rerender } = renderHook(({ on }) => useEpisodesEntitlement(on), {
      initialProps: { on: true },
    });
    await waitFor(() => expect(result.current.entitled).toBe(true));
    rerender({ on: false });
    expect(result.current).toEqual({ status: 'unavailable', entitled: false });
  });

  it('reports loading, not unavailable, when purchases are switched on', () => {
    purchases.getCustomerInfo.mockReturnValue(new Promise<CustomerInfo>(() => {}));
    const { result, rerender } = renderHook(({ on }) => useEpisodesEntitlement(on), {
      initialProps: { on: false },
    });
    expect(result.current.status).toBe('unavailable');
    rerender({ on: true });
    expect(result.current).toEqual({ status: 'loading', entitled: false });
  });

  it('keeps a listener update when the first read fails later', async () => {
    let reject: (reason: Error) => void = () => {};
    purchases.getCustomerInfo.mockReturnValue(new Promise<CustomerInfo>((_, r) => (reject = r)));
    const { result } = renderHook(() => useEpisodesEntitlement(true));
    act(() => lastListener()(info(true)));
    await act(async () => reject(new Error('late')));
    expect(result.current).toEqual({ status: 'ready', entitled: true });
  });

  it('keeps a listener update when the first read resolves later with older info', async () => {
    let resolve: (value: CustomerInfo) => void = () => {};
    purchases.getCustomerInfo.mockReturnValue(new Promise<CustomerInfo>((r) => (resolve = r)));
    const { result } = renderHook(() => useEpisodesEntitlement(true));
    act(() => lastListener()(info(true)));
    await act(async () => resolve(info(null)));
    expect(result.current).toEqual({ status: 'ready', entitled: true });
  });
});
