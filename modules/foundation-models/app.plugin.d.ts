import type { ConfigPlugin } from 'expo/config-plugins';

export interface RosterFoundationModelsPluginOptions {
  /** Claim com.apple.developer.private-cloud-compute. Default: the ROSTER_PCC_ENTITLEMENT=1 env flag, else off. */
  privateCloudCompute?: boolean;
  /** Write com.apple.developer.default-data-protection. Default true; the sideload passes false (goodparts-oak6). */
  dataProtection?: boolean;
}

declare const withRosterFoundationModels: ConfigPlugin<RosterFoundationModelsPluginOptions | undefined> & {
  isPrivateCloudComputeEnabled(options: RosterFoundationModelsPluginOptions | undefined, env: Record<string, string | undefined>): boolean;
  isDataProtectionEnabled(options: RosterFoundationModelsPluginOptions | undefined): boolean;
  applyEntitlements(entitlements: Record<string, unknown>, enabled: boolean, dataProtection?: boolean): Record<string, unknown>;
  applyInfoPlist(infoPlist: Record<string, unknown>, enabled: boolean): Record<string, unknown>;
  applyBackgroundTask(infoPlist: Record<string, unknown>): Record<string, unknown>;
  NIGHTLY_TASK_IDENTIFIER: string;
  PCC_ENTITLEMENT: string;
  /** com.apple.developer.default-data-protection, written unless `dataProtection: false`. */
  DATA_PROTECTION_ENTITLEMENT: string;
  /** Its value: the protection class every file the app creates gets (goodparts-82q). */
  DATA_PROTECTION_CLASS: string;
  INFO_PLIST_KEY: string;
  ENV_FLAG: string;
};

export = withRosterFoundationModels;
