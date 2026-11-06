/**
 * The paywall's copy (goodparts-dsvh). The coordinator fixed these strings on the bead on
 * 2026-11-05, under Nick's delegation; change them only there first. Prices come from the
 * RevenueCat packages' localized price strings and are never written here. No show terms
 * (seed pack `forbiddenTerms`; copy.test.ts holds that).
 */
export type Plan = 'annual' | 'monthly';

export const PAYWALL_COPY = {
  title: 'Get every episode',
  body: 'Your notes, your roster and your nicknames stay free. Roster Episodes turns each week into an episode: who moved up, who’s new, who slipped and who’s back.',
  annualSuffix: 'a year · first week free',
  monthlySuffix: 'a month',
  startTrial: 'Start free week',
  subscribe: 'Subscribe',
  notNow: 'Not now',
  restore: 'Restore Purchases',
  restored: 'Roster Episodes restored.',
  nothingToRestore: 'No purchases to restore on this Apple Account.',
  purchaseFailed: 'The purchase didn’t go through. You haven’t been charged.',
  /** Not on the bead: a restore the App Store could not answer. Proposed to the coordinator in the PR. */
  restoreFailed: 'Couldn’t reach the App Store to restore. Try again.',
  /** Not on the bead: offerings missing or unreachable. Proposed to the coordinator in the PR. */
  pricesUnavailable: 'Couldn’t load prices from the App Store.',
  /** Not on the bead: Ask to Buy, or any purchase the store accepted but has not charged yet. */
  purchasePending: 'Waiting for approval from the App Store. The episodes unlock once it goes through.',
  tryAgain: 'Try again',
  legal: 'Payment is charged to your Apple Account when you confirm. The subscription renews automatically unless you cancel at least 24 hours before the end of the period. Manage it in your Apple Account settings.',
  terms: 'Terms of Use',
  privacy: 'Privacy Policy',
} as const;

/**
 * "Annual · {price} a year · first week free" or "Monthly · {price} a month", from the store's string.
 * `trial` is whether the free week applies to this account (packages.ts `trialApplies`); a lapsed
 * subscriber who used it is charged the full price at once, so the promise is dropped for them.
 */
export function planLabel(plan: Plan, priceString: string, trial: boolean): string {
  if (plan === 'monthly') return `Monthly · ${priceString} ${PAYWALL_COPY.monthlySuffix}`;
  return trial ? `Annual · ${priceString} ${PAYWALL_COPY.annualSuffix}` : `Annual · ${priceString} ${PAYWALL_COPY.annualSuffix.split(' · ')[0]}`;
}

/** The primary button follows the selected plan: the annual plan starts its free week when one applies. */
export function primaryLabel(plan: Plan, trial: boolean): string {
  return plan === 'annual' && trial ? PAYWALL_COPY.startTrial : PAYWALL_COPY.subscribe;
}
