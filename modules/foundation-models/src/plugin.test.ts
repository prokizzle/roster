import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import plugin from '../app.plugin.js';

const { applyEntitlements, applyInfoPlist, ENV_FLAG, INFO_PLIST_KEY, isPrivateCloudComputeEnabled, PCC_ENTITLEMENT } = plugin;

describe('PCC entitlement flag', () => {
  it('is off by default', () => {
    expect(isPrivateCloudComputeEnabled(undefined, {})).toBe(false);
    expect(isPrivateCloudComputeEnabled({}, {})).toBe(false);
  });

  it('turns on with the env flag set to exactly 1', () => {
    expect(isPrivateCloudComputeEnabled(undefined, { [ENV_FLAG]: '1' })).toBe(true);
    expect(isPrivateCloudComputeEnabled(undefined, { [ENV_FLAG]: 'true' })).toBe(false);
  });

  it('lets the option win over the env flag', () => {
    expect(isPrivateCloudComputeEnabled({ privateCloudCompute: false }, { [ENV_FLAG]: '1' })).toBe(false);
    expect(isPrivateCloudComputeEnabled({ privateCloudCompute: true }, {})).toBe(true);
  });
});

describe('entitlements', () => {
  it('adds the key only when enabled and never mutates the input', () => {
    const input = { 'aps-environment': 'production' };
    const on = applyEntitlements(input, true);
    expect(on[PCC_ENTITLEMENT]).toBe(true);
    expect(on['aps-environment']).toBe('production');
    expect(input).toEqual({ 'aps-environment': 'production' });
  });

  it('removes a stale key when disabled', () => {
    expect(applyEntitlements({ [PCC_ENTITLEMENT]: true }, false)).toEqual({});
  });
});

describe('Info.plist flag', () => {
  it('mirrors the entitlement state for the native module', () => {
    expect(applyInfoPlist({ CFBundleName: 'Roster' }, false)[INFO_PLIST_KEY]).toBe(false);
    expect(applyInfoPlist({}, true)[INFO_PLIST_KEY]).toBe(true);
  });
});

describe('app.json', () => {
  it('lists the plugin without forcing the flag on', () => {
    const appJson = JSON.parse(readFileSync(resolve(process.cwd(), 'app.json'), 'utf8')).expo;
    const entry = appJson.plugins.find(
      (p: unknown) => p === './modules/foundation-models/app.plugin.js' || (Array.isArray(p) && p[0] === './modules/foundation-models/app.plugin.js'),
    );
    expect(entry).toBeDefined();
    if (Array.isArray(entry)) expect(entry[1]?.privateCloudCompute).not.toBe(true);
  });
});

describe('nightly background task', () => {
  const { applyBackgroundTask, NIGHTLY_TASK_IDENTIFIER } = plugin;

  it('permits the identifier and the processing background mode, once each', () => {
    const out = applyBackgroundTask({ UIBackgroundModes: ['audio'], BGTaskSchedulerPermittedIdentifiers: ['other'] });
    expect(out.BGTaskSchedulerPermittedIdentifiers).toEqual(['other', NIGHTLY_TASK_IDENTIFIER]);
    expect(out.UIBackgroundModes).toEqual(['audio', 'processing']);
    expect(applyBackgroundTask(out)).toEqual(out);
    expect(applyBackgroundTask({})).toEqual({
      BGTaskSchedulerPermittedIdentifiers: [NIGHTLY_TASK_IDENTIFIER],
      UIBackgroundModes: ['processing'],
    });
  });

  it('does not mutate its input', () => {
    const input = { UIBackgroundModes: ['audio'] };
    applyBackgroundTask(input);
    expect(input).toEqual({ UIBackgroundModes: ['audio'] });
  });

  it('uses the identifier the Swift side registers', () => {
    const swift = readFileSync(resolve(process.cwd(), 'modules/foundation-models/ios/Core/NightlyTaskLog.swift'), 'utf8');
    expect(swift).toContain(`nightlyTaskIdentifier = "${NIGHTLY_TASK_IDENTIFIER}"`);
    expect(NIGHTLY_TASK_IDENTIFIER).toBe('com.feelingmindful.roster.nightly');
  });
});
