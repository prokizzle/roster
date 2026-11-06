/**
 * The "onboarding seen" flag (goodparts-fzhh). It lives in its own small key-value file
 * (expo-sqlite's kv-store, `roster-prefs.db`), outside the protected roster store: it holds no
 * note, name or roster data, and onboarding must show before the store is ever opened.
 * "Delete everything" clears it, so a wiped phone starts at the welcome screen again.
 */

export interface PrefsStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  removeItemAsync(key: string): Promise<boolean>;
}

export const ONBOARDING_KEY = 'roster.onboarding.v1';
const SEEN = 'seen';

export async function hasSeenOnboarding(storage: PrefsStorage): Promise<boolean> {
  return (await storage.getItemAsync(ONBOARDING_KEY)) === SEEN;
}

export function markOnboardingSeen(storage: PrefsStorage): Promise<void> {
  return storage.setItemAsync(ONBOARDING_KEY, SEEN);
}

export async function clearOnboarding(storage: PrefsStorage): Promise<void> {
  await storage.removeItemAsync(ONBOARDING_KEY);
}
