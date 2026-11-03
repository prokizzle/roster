import type { ConfigPlugin } from 'expo/config-plugins';

export interface RosterFoundationModelsPluginOptions {
  /** Claim com.apple.developer.private-cloud-compute. Default: the ROSTER_PCC_ENTITLEMENT=1 env flag, else off. */
  privateCloudCompute?: boolean;
}

declare const withRosterFoundationModels: ConfigPlugin<RosterFoundationModelsPluginOptions | undefined> & {
  isPrivateCloudComputeEnabled(options: RosterFoundationModelsPluginOptions | undefined, env: Record<string, string | undefined>): boolean;
  applyEntitlements(entitlements: Record<string, unknown>, enabled: boolean): Record<string, unknown>;
  applyInfoPlist(infoPlist: Record<string, unknown>, enabled: boolean): Record<string, unknown>;
  applyBackgroundTask(infoPlist: Record<string, unknown>): Record<string, unknown>;
  NIGHTLY_TASK_IDENTIFIER: string;
  PCC_ENTITLEMENT: string;
  INFO_PLIST_KEY: string;
  ENV_FLAG: string;
};

export = withRosterFoundationModels;
