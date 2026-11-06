/**
 * The two links under the legal line. Terms of Use is Apple's standard EULA, which the App Store
 * listing also points at. The privacy page does not exist yet (remaining-spike.md, "Privacy policy
 * and support URLs"); the store build waits for it and for Nick's approval of its text.
 */
export const PAYWALL_LINKS = {
  terms: 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/',
  privacy: 'https://feelingmindful.com/apps/roster/privacy',
} as const;

export type PaywallLink = keyof typeof PAYWALL_LINKS;
