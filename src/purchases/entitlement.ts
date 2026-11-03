import type { CustomerInfo } from 'react-native-purchases';
import { EPISODES_ENTITLEMENT_ID } from './catalog';

/** True only when the `episodes` entitlement is present and active. A trial counts as active. */
export function hasEpisodesEntitlement(info: CustomerInfo | null | undefined): boolean {
  const entitlement = info?.entitlements.active[EPISODES_ENTITLEMENT_ID];
  return entitlement?.isActive === true;
}
