import { useEffect, useState } from 'react';
import Purchases, { type CustomerInfo } from 'react-native-purchases';
import { hasEpisodesEntitlement } from './entitlement';

/**
 * - `unavailable`: purchases are off (no SDK key); the episode stays locked.
 * - `loading`: the first CustomerInfo has not arrived.
 * - `error`: RevenueCat could not be read; the episode stays locked and the caller may retry.
 * - `ready`: `entitled` says whether the weekly episode is unlocked.
 */
export type EpisodesEntitlementState =
  | { status: 'unavailable'; entitled: false }
  | { status: 'loading'; entitled: false }
  | { status: 'error'; entitled: false }
  | { status: 'ready'; entitled: boolean };

const LOCKED_LOADING: EpisodesEntitlementState = { status: 'loading', entitled: false };
const LOCKED_UNAVAILABLE: EpisodesEntitlementState = { status: 'unavailable', entitled: false };
const LOCKED_ERROR: EpisodesEntitlementState = { status: 'error', entitled: false };

function readyFrom(info: CustomerInfo): EpisodesEntitlementState {
  return { status: 'ready', entitled: hasEpisodesEntitlement(info) };
}

/**
 * Whether the weekly episode is unlocked. Reads CustomerInfo once, then follows RevenueCat's
 * updates (a purchase, a restore, an expiry seen on refresh). Pass `configured` from
 * `configurePurchases()`.
 */
export function useEpisodesEntitlement(configured: boolean): EpisodesEntitlementState {
  const [state, setState] = useState<EpisodesEntitlementState>(LOCKED_LOADING);

  useEffect(() => {
    if (!configured) return;
    setState(LOCKED_LOADING);
    let active = true;
    // A listener update (purchase, restore) is newer than the first read; once one arrives,
    // the first read's result or error no longer applies.
    let heardUpdate = false;
    const onUpdate = (info: CustomerInfo) => {
      heardUpdate = true;
      if (active) setState(readyFrom(info));
    };
    Purchases.addCustomerInfoUpdateListener(onUpdate);
    Purchases.getCustomerInfo().then(
      (info) => {
        if (active && !heardUpdate) setState(readyFrom(info));
      },
      () => {
        if (active && !heardUpdate) setState(LOCKED_ERROR);
      },
    );
    return () => {
      active = false;
      Purchases.removeCustomerInfoUpdateListener(onUpdate);
    };
  }, [configured]);

  // Derived, not stored: switching purchases off locks on that same render.
  return configured ? state : LOCKED_UNAVAILABLE;
}
