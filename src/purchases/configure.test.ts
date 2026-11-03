import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const purchases = vi.hoisted(() => ({
  configure: vi.fn(),
  setLogLevel: vi.fn(),
  logIn: vi.fn(),
}));

vi.mock('react-native-purchases', () => ({
  default: purchases,
  LOG_LEVEL: { DEBUG: 'DEBUG', WARN: 'WARN' },
}));

import { configurePurchases, readPublicApiKey } from './configure';

// Synthetic ids only.
const SUPABASE_UID = '0b6f3c1e-7a2d-4e59-9c8a-1f2e3d4c5b6a';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('readPublicApiKey', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns the EAS env key', () => {
    vi.stubEnv('EXPO_PUBLIC_RC_IOS_KEY', 'appl_synthetic');
    expect(readPublicApiKey()).toBe('appl_synthetic');
  });

  it('trims whitespace a pasted secret can carry', () => {
    vi.stubEnv('EXPO_PUBLIC_RC_IOS_KEY', ' appl_synthetic\n');
    expect(readPublicApiKey()).toBe('appl_synthetic');
  });

  it('treats a missing or blank key as no key', () => {
    vi.stubEnv('EXPO_PUBLIC_RC_IOS_KEY', '  ');
    expect(readPublicApiKey()).toBeUndefined();
    vi.stubEnv('EXPO_PUBLIC_RC_IOS_KEY', undefined);
    expect(readPublicApiKey()).toBeUndefined();
  });
});

describe('configurePurchases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('configures nothing without a key', () => {
    expect(configurePurchases(undefined)).toBe(false);
    expect(purchases.configure).not.toHaveBeenCalled();
  });

  it('configures with the key alone, so RevenueCat makes an app-scoped anonymous id', () => {
    expect(configurePurchases('appl_synthetic')).toBe(true);
    expect(purchases.setLogLevel).toHaveBeenCalledWith('WARN');
    expect(purchases.configure).toHaveBeenCalledTimes(1);
    const options = purchases.configure.mock.calls[0][0];
    expect(options).toEqual({ apiKey: 'appl_synthetic' });
    expect(options).not.toHaveProperty('appUserID');
    expect(JSON.stringify(options)).not.toContain(SUPABASE_UID);
    expect(purchases.logIn).not.toHaveBeenCalled();
  });
});

describe('app_user_id is never auth.users.id', () => {
  // Any logIn or appUserID would hand RevenueCat a caller-chosen id, the path by which the
  // shared Supabase uid could reach it. Changing this needs a new decision (037, SIM-249).
  it('no Roster source sets a RevenueCat app user id', () => {
    const root = resolve(process.cwd());
    const files = [...sourceFiles(join(root, 'src')), join(root, 'App.tsx')];
    const offenders = files.filter((file) => {
      const text = readFileSync(file, 'utf8');
      return /\bPurchases\.logIn\b|\bappUserID\s*:/.test(text);
    });
    expect(offenders).toEqual([]);
  });
});
