import Purchases from 'react-native-purchases';
import { type RestoreOutcome, restoreOutcome } from '../paywall/packages';

export type RestoreResult = RestoreOutcome | 'restoreFailed';

/**
 * Restore Purchases, the one flow the paywall and Settings share (goodparts-dsvh, goodparts-5uod).
 * Never rejects. With purchases off (no SDK key) nothing is asked: an unconfigured SDK rejects the
 * call, so it reads as the store not answering. Unlocking follows CustomerInfo, not this result.
 */
export async function restorePurchases(configured: boolean): Promise<RestoreResult> {
  if (!configured) return 'restoreFailed';
  try {
    return restoreOutcome(await Purchases.restorePurchases());
  } catch {
    return 'restoreFailed';
  }
}
