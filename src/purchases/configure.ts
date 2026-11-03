import Purchases, { LOG_LEVEL } from 'react-native-purchases';

/**
 * RevenueCat's public iOS SDK key, read at build time from EAS env. Expo inlines EXPO_PUBLIC_*
 * only on a static `process.env.X` read, so keep this read literal. With no key the app runs
 * with purchases off instead of falling back to a test project.
 */
export function readPublicApiKey(): string | undefined {
  const key = process.env.EXPO_PUBLIC_RC_IOS_KEY?.trim();
  return key ? key : undefined;
}

/**
 * Configure RevenueCat with an app-scoped customer id. We pass no app user id and never log a
 * user in, so RevenueCat makes its own anonymous id for this install of this app.
 * The shared Supabase uid (auth.users.id) never reaches RevenueCat, so RevenueCat cannot join
 * a person's Roster purchases with their GoodParts or other apps' purchases (decision 037,
 * SIM-249). Restore Purchases carries an App Store subscription to a new install.
 *
 * Returns false, and configures nothing, when no key is set.
 */
export function configurePurchases(apiKey: string | undefined = readPublicApiKey()): boolean {
  if (!apiKey) return false;
  Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.DEBUG : LOG_LEVEL.WARN);
  Purchases.configure({ apiKey });
  return true;
}
