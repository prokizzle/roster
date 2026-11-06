import { Linking } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../modules/foundation-models/src', () => ({ availability: vi.fn(async () => ({ status: 'available' })) }));

const { onDeviceProbe, openSystemSettings } = await import('./system');

describe('system glue', () => {
  it('asks only about the on-device model, which extraction uses', async () => {
    const { availability } = await import('../../modules/foundation-models/src');
    await expect(onDeviceProbe()).resolves.toEqual({ status: 'available' });
    expect(availability).toHaveBeenCalledWith('onDevice');
  });

  it('opens Settings and swallows a refusal', async () => {
    // react-native-web has no openSettings; iOS does.
    const open = vi.fn(async () => Promise.reject(new Error('no')));
    Object.assign(Linking, { openSettings: open });
    openSystemSettings();
    expect(open).toHaveBeenCalled();
    await Promise.resolve();
  });
});
