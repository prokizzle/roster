import type { CustomerInfo, INTRO_ELIGIBILITY_STATUS, IntroEligibility, PURCHASES_ERROR_CODE, PurchasesOfferings, PurchasesPackage } from 'react-native-purchases';
import { PRODUCT_IDS } from '../purchases/catalog';
import { hasEpisodesEntitlement } from '../purchases/entitlement';

export interface EpisodePackages {
  readonly monthly: PurchasesPackage;
  readonly annual: PurchasesPackage;
}

/**
 * The two Roster Episodes packages from the current offering, matched by App Store product id so
 * a renamed RevenueCat package or a stray product cannot be sold by mistake. Null when either is
 * missing: the paywall then shows no prices and keeps Restore.
 */
export function pickPackages(offerings: PurchasesOfferings): EpisodePackages | null {
  const available = offerings.current?.availablePackages ?? [];
  const monthly = available.find((p) => p.product.identifier === PRODUCT_IDS.monthly);
  const annual = available.find((p) => p.product.identifier === PRODUCT_IDS.annual);
  return monthly && annual ? { monthly, annual } : null;
}

export type RestoreOutcome = 'restored' | 'nothingToRestore';

/** Restore returns the whole CustomerInfo; only an active `episodes` entitlement counts as restored. */
export function restoreOutcome(info: CustomerInfo): RestoreOutcome {
  return hasEpisodesEntitlement(info) ? 'restored' : 'nothingToRestore';
}

// RevenueCat's code for a purchase the person cancelled in the App Store sheet. A type-only import
// ties the literal to the SDK's enum (the bridge delivers the code as a string) and keeps the native
// module out of this pure helper, as Simple Rituals does for its pending-payment code.
const PURCHASE_CANCELLED: `${PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR}` = '1';

/** True when the person dismissed the App Store sheet themselves; nothing to tell them then. */
export function isCancelled(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { code?: unknown; userCancelled?: unknown };
  if (e.userCancelled === true) return true;
  return e.code !== undefined && e.code !== null && String(e.code) === PURCHASE_CANCELLED;
}

// Ask to Buy on iOS: the store accepted the purchase but has not charged it. Not a failure; the
// entitlement arrives once a parent approves.
const PAYMENT_PENDING: `${PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR}` = '20';

/** True when the purchase awaits approval rather than having failed. */
export function isPending(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { code?: unknown };
  return e.code !== undefined && e.code !== null && String(e.code) === PAYMENT_PENDING;
}

const ELIGIBLE: `${INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE}` = '2';

/**
 * Whether the annual plan's free week applies to this account: the product must carry an intro
 * offer and RevenueCat must say the account is eligible. Unknown counts as no, so the paywall never
 * promises a week it cannot give (an expired subscriber who used it pays the full price at once).
 */
export function trialApplies(annual: PurchasesPackage, eligibility: Record<string, IntroEligibility>): boolean {
  if (!annual.product.introPrice) return false;
  const status = eligibility[annual.product.identifier]?.status;
  return status !== undefined && String(status) === ELIGIBLE;
}
