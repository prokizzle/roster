/**
 * The "Write a sample week" action (goodparts-0pp). It exists to prove the Private Cloud Compute
 * `respond()` call on a TestFlight phone before any real week exists, so it is gated on a build
 * flag that only the `testflight` EAS profile sets (eas.json). Production and preview never render
 * it. Expo inlines `EXPO_PUBLIC_*` only on a literal `process.env.X` read, so the screen passes
 * `process.env.EXPO_PUBLIC_ROSTER_SAMPLE_WEEK` itself; this module only decides what counts as on.
 */
export const SAMPLE_WEEK_FLAG = 'EXPO_PUBLIC_ROSTER_SAMPLE_WEEK';

export function isSampleWeekEnabled(value: string | undefined): boolean {
  return value?.trim() === '1';
}
