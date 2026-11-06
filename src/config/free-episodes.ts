/**
 * The sideload build's paywall switch (goodparts-oak6, decision 012). With the flag set to `1` at
 * bundle time the weekly episode is free: RevenueCat is never configured, `EpisodeGate` renders the
 * episode in place of the paywall, and Restore Purchases has nowhere to appear. No EAS profile sets
 * it (`free-episodes.test.ts`); `scripts/sideload-prebuild.mjs` writes it to `.env.local`.
 *
 * Expo inlines EXPO_PUBLIC_* only on a static `process.env.X` read, so App.tsx reads it literally
 * and passes the value here.
 */
export const FREE_EPISODES_FLAG = 'EXPO_PUBLIC_ROSTER_FREE_EPISODES';

export function isFreeEpisodesEnabled(value: string | undefined): boolean {
  return value?.trim() === '1';
}
