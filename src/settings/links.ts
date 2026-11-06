import { PAYWALL_LINKS } from '../paywall/links';

/**
 * Settings' two links (goodparts-5uod). The pages are feeling-mindful-website's, not yet live;
 * `links.test.ts` pins both, and the store build waits for them.
 */
export const SETTINGS_LINKS = {
  privacy: PAYWALL_LINKS.privacy,
  support: 'https://feelingmindful.com/apps/roster/support',
} as const;

export type SettingsLink = keyof typeof SETTINGS_LINKS;
