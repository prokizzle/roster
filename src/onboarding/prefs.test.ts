import { describe, expect, it } from 'vitest';
import { memoryPrefs } from './memory-prefs';
import { clearOnboarding, hasSeenOnboarding, markOnboardingSeen, ONBOARDING_KEY } from './prefs';

describe('onboarding prefs', () => {
  it('is unseen on a fresh install, seen once marked, and unseen again after a clear', async () => {
    const prefs = memoryPrefs();
    expect(await hasSeenOnboarding(prefs)).toBe(false);
    await markOnboardingSeen(prefs);
    expect(await hasSeenOnboarding(prefs)).toBe(true);
    await clearOnboarding(prefs);
    expect(await hasSeenOnboarding(prefs)).toBe(false);
  });

  it('treats an unknown stored value as unseen', async () => {
    expect(await hasSeenOnboarding(memoryPrefs({ [ONBOARDING_KEY]: 'maybe' }))).toBe(false);
  });
});
