import { Linking } from 'react-native';
import { availability } from '../../modules/foundation-models/src';
import type { AvailabilityProbe } from './useModelAvailability';

/** Extraction only ever runs on the device, so on-device availability is the one that matters. */
export const onDeviceProbe: AvailabilityProbe = () => availability('onDevice');

/** "Open Settings": the app's page in iOS Settings, one step from Apple Intelligence. */
export function openSystemSettings(): void {
  Linking.openSettings().catch(() => undefined);
}
