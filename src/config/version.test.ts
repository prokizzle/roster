import { afterEach, describe, expect, it, vi } from 'vitest';

const constants = vi.hoisted(() => ({ expoConfig: { version: '1.0.0' } as { version?: string } | null }));
vi.mock('expo-constants', () => ({ default: constants }));

import { appVersion } from './version';

afterEach(() => {
  constants.expoConfig = { version: '1.0.0' };
});

describe('appVersion (goodparts-5uod)', () => {
  it('reads the version the build embedded, not one written in the code', () => {
    expect(appVersion()).toBe('1.0.0');
    constants.expoConfig = { version: '1.0.1' };
    expect(appVersion()).toBe('1.0.1');
  });

  it('is null when the config has no version', () => {
    constants.expoConfig = null;
    expect(appVersion()).toBeNull();
    constants.expoConfig = { version: '' };
    expect(appVersion()).toBeNull();
  });
});
