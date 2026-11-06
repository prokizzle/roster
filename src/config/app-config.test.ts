import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyVariant, FOUNDATION_MODELS_PLUGIN, SENTRY_PLUGIN, SIDELOAD_BUNDLE_IDENTIFIER, VARIANT_FLAG } from '../../app.config.js';
import { BUNDLE_IDENTIFIER } from './app';

// app.config.js wraps app.json (goodparts-oak6, decision 012). Without ROSTER_VARIANT it must hand
// app.json back untouched, so the store build's config, and with it the fingerprint, do not move.
const appJson = JSON.parse(readFileSync(resolve(process.cwd(), 'app.json'), 'utf8')).expo;
const text = () => JSON.stringify(appJson);

describe('app.config.js without a variant', () => {
  it('returns app.json unchanged', () => {
    const before = text();
    expect(JSON.stringify(applyVariant(appJson, {}))).toBe(before);
    expect(JSON.stringify(applyVariant(appJson, { [VARIANT_FLAG]: '' }))).toBe(before);
    expect(text()).toBe(before);
  });

  it('refuses a variant it does not know', () => {
    expect(() => applyVariant(appJson, { [VARIANT_FLAG]: 'testflight' })).toThrow(/ROSTER_VARIANT/);
  });
});

describe('the sideload variant', () => {
  const sideload = applyVariant(appJson, { [VARIANT_FLAG]: 'sideload' });

  it('uses its own bundle id on both platforms, since the store id belongs to the paid team', () => {
    expect(SIDELOAD_BUNDLE_IDENTIFIER).toBe(`${BUNDLE_IDENTIFIER}.sideload`);
    expect(sideload.ios.bundleIdentifier).toBe(SIDELOAD_BUNDLE_IDENTIFIER);
    expect(sideload.android.package).toBe(SIDELOAD_BUNDLE_IDENTIFIER);
  });

  it('names no Apple team, so Xcode offers the Personal Team', () => {
    expect(sideload.ios).not.toHaveProperty('appleTeamId');
  });

  it('turns EAS Update off', () => {
    expect(sideload.updates).toEqual({ enabled: false });
    expect(sideload.runtimeVersion).toEqual(appJson.runtimeVersion);
  });

  it('claims neither Private Cloud Compute nor Data Protection, so a Personal Team profile signs it', () => {
    // Xcode on 2026-11-06: the Personal Team profile "doesn't match the entitlements file's value
    // for the com.apple.developer.default-data-protection entitlement". The class it named is
    // iOS's default for app files, and DirectoryProtection.swift sets it on the store regardless.
    const entry = sideload.plugins.find((p: unknown) => Array.isArray(p) && p[0] === FOUNDATION_MODELS_PLUGIN);
    expect(entry).toEqual([FOUNDATION_MODELS_PLUGIN, { privateCloudCompute: false, dataProtection: false }]);
    expect(sideload.plugins.filter((p: unknown) => p === FOUNDATION_MODELS_PLUGIN || (Array.isArray(p) && p[0] === FOUNDATION_MODELS_PLUGIN))).toHaveLength(1);
  });

  it('drops the Sentry config plugin, so Xcode has no upload phase to fail without a token', () => {
    expect(sideload.plugins).not.toContain(SENTRY_PLUGIN);
    expect(appJson.plugins).toContain(SENTRY_PLUGIN);
  });

  it('changes nothing else', () => {
    const { ios, android, updates, plugins, ...rest } = sideload;
    const { ios: baseIos, android: baseAndroid, updates: _u, plugins: basePlugins, ...baseRest } = appJson;
    expect(rest).toEqual(baseRest);
    const { bundleIdentifier: _b, appleTeamId: _t, ...baseIosRest } = baseIos;
    const { bundleIdentifier: _sb, ...iosRest } = ios;
    expect(iosRest).toEqual(baseIosRest);
    expect({ ...android, package: baseAndroid.package }).toEqual(baseAndroid);
    const others = (list: unknown[]) => list.filter((p) => p !== SENTRY_PLUGIN && !(Array.isArray(p) && p[0] === FOUNDATION_MODELS_PLUGIN) && p !== FOUNDATION_MODELS_PLUGIN);
    expect(others(plugins)).toEqual(others(basePlugins));
    expect(text()).toBe(JSON.stringify(appJson));
  });
});
