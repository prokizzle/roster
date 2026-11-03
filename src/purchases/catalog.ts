/**
 * The Roster's RevenueCat catalog (goodparts-22y). Project proj1e33eb68 holds only The Roster.
 * The roster, nicknames and share text are free; the weekly episode is paid.
 * The App Store products do not exist yet: App Store Connect refuses new in-app purchases until
 * the Account Holder accepts the Paid Applications Schedule.
 */
export const EPISODES_ENTITLEMENT_ID = 'episodes';

export const PRODUCT_IDS = {
  monthly: 'roster_episodes_monthly',
  annual: 'roster_episodes_annual',
} as const;
