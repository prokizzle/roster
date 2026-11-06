/**
 * The paywall, in the voice (goodparts-9yfm; strings from Nick's design on the bead). Prices
 * come from the RevenueCat packages' localized price strings and are never written here. The
 * legal line keeps Apple's subscription terms as complete sentences after a voiced lead-in.
 */
export type Plan = 'annual' | 'monthly';

export const PAYWALL_COPY = {
  title: 'Babe. You need the episodes.',
  body: "Notes, roster and nicknames are free, because I'm generous. The episodes are where I tell you who moved up, who's new, who slipped and who came crawling back.",
  annualSuffix: 'a year · first week free',
  monthlySuffix: 'a month',
  startTrial: 'Start my free week',
  subscribe: 'Subscribe',
  notNow: "Not now. I'm in denial.",
  /** Stays standard: reviewers look for it. */
  restore: 'Restore Purchases',
  restored: 'Roster Episodes is back. Missed me?',
  nothingToRestore: 'Nothing to restore on this Apple Account, babe.',
  purchaseFailed: "That didn't go through, and you weren't charged. Breathe.",
  restoreFailed: 'The App Store is ignoring us. Try again.',
  pricesUnavailable: "The App Store won't give me prices. Rude.",
  /** Ask to Buy, or any purchase the store accepted but has not charged yet. */
  purchasePending: "Waiting on the App Store's approval. The episodes unlock the second it goes through.",
  tryAgain: 'Try again',
  legal:
    'The boring part: payment is charged to your Apple Account when you confirm. The subscription renews automatically unless you cancel at least 24 hours before the end of the period. Manage it in your Apple Account settings.',
  terms: 'Terms of Use',
  privacy: 'Privacy Policy',
} as const;

/**
 * "Annual · {price} a year · first week free" or "Monthly · {price} a month", from the store's string.
 * `trial` is whether the free week applies to this account (paywall/packages.ts `trialApplies`); a
 * lapsed subscriber who used it is charged the full price at once, so the promise is dropped for them.
 */
export function planLabel(plan: Plan, priceString: string, trial: boolean): string {
  if (plan === 'monthly') return `Monthly · ${priceString} ${PAYWALL_COPY.monthlySuffix}`;
  return trial ? `Annual · ${priceString} ${PAYWALL_COPY.annualSuffix}` : `Annual · ${priceString} ${PAYWALL_COPY.annualSuffix.split(' · ')[0]}`;
}

/** The primary button follows the selected plan: the annual plan starts its free week when one applies. */
export function primaryLabel(plan: Plan, trial: boolean): string {
  return plan === 'annual' && trial ? PAYWALL_COPY.startTrial : PAYWALL_COPY.subscribe;
}
