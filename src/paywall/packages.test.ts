import type { CustomerInfo, PurchasesOfferings, PurchasesPackage } from 'react-native-purchases';
import { describe, expect, it } from 'vitest';
import { isCancelled, isPending, pickPackages, restoreOutcome, trialApplies } from './packages';

function pkg(identifier: string, product: string, priceString: string): PurchasesPackage {
  return { identifier, product: { identifier: product, priceString } } as unknown as PurchasesPackage;
}

function offerings(current: Partial<PurchasesOfferings['current']> | null): PurchasesOfferings {
  return { all: {}, current } as unknown as PurchasesOfferings;
}

describe('pickPackages', () => {
  const monthly = pkg('$rc_monthly', 'roster_episodes_monthly', '$4.99');
  const annual = pkg('$rc_annual', 'roster_episodes_annual', '$29.99');

  it('finds both products in the current offering by product id', () => {
    expect(pickPackages(offerings({ availablePackages: [annual, monthly] }))).toEqual({ monthly, annual });
  });

  it('returns null when the current offering lacks either product', () => {
    expect(pickPackages(offerings({ availablePackages: [monthly] }))).toBeNull();
    expect(pickPackages(offerings({ availablePackages: [] }))).toBeNull();
    expect(pickPackages(offerings(null))).toBeNull();
  });

  it('ignores a package for some other product', () => {
    const other = pkg('$rc_annual', 'some_other_annual', '$1.00');
    expect(pickPackages(offerings({ availablePackages: [other, monthly] }))).toBeNull();
  });
});

describe('restoreOutcome', () => {
  function info(isActive: boolean | null): CustomerInfo {
    const active = isActive === null ? {} : { episodes: { isActive } };
    return { entitlements: { active, all: active } } as unknown as CustomerInfo;
  }
  it('says restored only when the episodes entitlement came back active', () => {
    expect(restoreOutcome(info(true))).toBe('restored');
    expect(restoreOutcome(info(false))).toBe('nothingToRestore');
    expect(restoreOutcome(info(null))).toBe('nothingToRestore');
  });
});

describe('isCancelled', () => {
  it('recognises RevenueCat’s cancel code, by code or the legacy flag, and nothing else', () => {
    expect(isCancelled({ code: '1', userCancelled: true })).toBe(true);
    expect(isCancelled({ code: 1 })).toBe(true);
    expect(isCancelled({ code: '1' })).toBe(true);
    expect(isCancelled({ userCancelled: true })).toBe(true);
    expect(isCancelled({ code: '2', userCancelled: false })).toBe(false);
    expect(isCancelled(new Error('network'))).toBe(false);
    expect(isCancelled(null)).toBe(false);
  });
});

describe('isPending', () => {
  it('recognises Ask to Buy and other store-accepted, not yet charged purchases (code 20)', () => {
    expect(isPending({ code: '20' })).toBe(true);
    expect(isPending({ code: 20 })).toBe(true);
    expect(isPending({ code: '2' })).toBe(false);
    expect(isPending(null)).toBe(false);
  });
});

describe('trialApplies', () => {
  const annual = pkg('$rc_annual', 'roster_episodes_annual', '$29.99');
  const withIntro = { ...annual, product: { ...annual.product, introPrice: { price: 0, periodUnit: 'WEEK' } } } as unknown as PurchasesPackage;
  it('is true only when the product carries an intro offer and RevenueCat says this account is eligible', () => {
    expect(trialApplies(withIntro, { roster_episodes_annual: { status: 2, description: '' } })).toBe(true);
    expect(trialApplies(withIntro, { roster_episodes_annual: { status: 1, description: '' } })).toBe(false);
    expect(trialApplies(withIntro, { roster_episodes_annual: { status: 0, description: '' } })).toBe(false);
    expect(trialApplies(withIntro, {})).toBe(false);
    expect(trialApplies(annual, { roster_episodes_annual: { status: 2, description: '' } })).toBe(false);
  });
});
