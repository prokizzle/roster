import type { CustomerInfo } from 'react-native-purchases';
import { describe, expect, it } from 'vitest';
import { EPISODES_ENTITLEMENT_ID, PRODUCT_IDS } from './catalog';
import { hasEpisodesEntitlement } from './entitlement';

function customerInfo(active: Record<string, { isActive: boolean }>): CustomerInfo {
  return { entitlements: { active, all: active } } as unknown as CustomerInfo;
}

describe('catalog', () => {
  it('names the entitlement and products the coordinator chose', () => {
    expect(EPISODES_ENTITLEMENT_ID).toBe('episodes');
    expect(PRODUCT_IDS).toEqual({
      monthly: 'roster_episodes_monthly',
      annual: 'roster_episodes_annual',
    });
  });
});

describe('hasEpisodesEntitlement', () => {
  it('is true for an active episodes entitlement', () => {
    expect(hasEpisodesEntitlement(customerInfo({ episodes: { isActive: true } }))).toBe(true);
  });

  it('is false with no info, no entitlement, an inactive one, or another entitlement', () => {
    expect(hasEpisodesEntitlement(null)).toBe(false);
    expect(hasEpisodesEntitlement(undefined)).toBe(false);
    expect(hasEpisodesEntitlement(customerInfo({}))).toBe(false);
    expect(hasEpisodesEntitlement(customerInfo({ episodes: { isActive: false } }))).toBe(false);
    expect(hasEpisodesEntitlement(customerInfo({ pro: { isActive: true } }))).toBe(false);
  });
});
