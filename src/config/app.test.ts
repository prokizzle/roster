import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_SLUG, BUNDLE_IDENTIFIER, IOS_DEPLOYMENT_TARGET } from './app';

// vitest runs from the repo root; import.meta.url is not a file: URL under jsdom.
const appJson = JSON.parse(readFileSync(resolve(process.cwd(), 'app.json'), 'utf8')).expo;

describe('app identity', () => {
  it('matches app.json', () => {
    expect(appJson.slug).toBe(APP_SLUG);
    expect(appJson.ios.bundleIdentifier).toBe(BUNDLE_IDENTIFIER);
    expect(appJson.android.package).toBe(BUNDLE_IDENTIFIER);
    expect(appJson.runtimeVersion).toEqual({ policy: 'fingerprint' });
  });

  it('targets iOS 27 through expo-build-properties', () => {
    const plugin = appJson.plugins.find((p: unknown) => Array.isArray(p) && p[0] === 'expo-build-properties');
    expect(plugin[1].ios.deploymentTarget).toBe(IOS_DEPLOYMENT_TARGET);
  });
});
