// Private Cloud Compute entitlement, behind a flag that defaults off (goodparts-8kk).
//
// PCC needs the managed entitlement com.apple.developer.private-cloud-compute, which Apple grants
// per app; Nick has applied and not yet been granted it. A build that claims an entitlement its
// provisioning profile lacks fails to sign, so the entitlement is written only when asked for:
// the plugin option `privateCloudCompute: true`, or the environment variable
// ROSTER_PCC_ENTITLEMENT=1 (set it in the EAS profile once the grant lands). Default: off.
//
// The same flag writes RosterPrivateCloudComputeEntitled into Info.plist. The native module reads
// it and refuses PCC with `entitlementMissing` before touching the model, because an unentitled
// PCC respond() can trap the process on iOS instead of throwing.
//
// `expo/config-plugins` is required lazily, as in apps/goodparts/plugins: the pure half is what
// the tests use.

const PCC_ENTITLEMENT = 'com.apple.developer.private-cloud-compute';
const INFO_PLIST_KEY = 'RosterPrivateCloudComputeEntitled';
const ENV_FLAG = 'ROSTER_PCC_ENTITLEMENT';

/** Pure: whether this build claims the entitlement. The option wins; else the env flag; else off. */
function isPrivateCloudComputeEnabled(options, env) {
  if (options && typeof options.privateCloudCompute === 'boolean') return options.privateCloudCompute;
  return (env || {})[ENV_FLAG] === '1';
}

/** Pure: the entitlements with the PCC key present only when enabled. */
function applyEntitlements(entitlements, enabled) {
  const out = { ...entitlements };
  if (enabled) out[PCC_ENTITLEMENT] = true;
  else delete out[PCC_ENTITLEMENT];
  return out;
}

/** Pure: the Info.plist with the flag the native module reads. */
function applyInfoPlist(infoPlist, enabled) {
  return { ...infoPlist, [INFO_PLIST_KEY]: enabled };
}

function withRosterFoundationModels(config, options) {
  const { withEntitlementsPlist, withInfoPlist } = require('expo/config-plugins');
  const enabled = isPrivateCloudComputeEnabled(options, process.env);
  config = withEntitlementsPlist(config, (config) => {
    config.modResults = applyEntitlements(config.modResults, enabled);
    return config;
  });
  return withInfoPlist(config, (config) => {
    config.modResults = applyInfoPlist(config.modResults, enabled);
    return config;
  });
}

module.exports = withRosterFoundationModels;
module.exports.isPrivateCloudComputeEnabled = isPrivateCloudComputeEnabled;
module.exports.applyEntitlements = applyEntitlements;
module.exports.applyInfoPlist = applyInfoPlist;
module.exports.PCC_ENTITLEMENT = PCC_ENTITLEMENT;
module.exports.INFO_PLIST_KEY = INFO_PLIST_KEY;
module.exports.ENV_FLAG = ENV_FLAG;
