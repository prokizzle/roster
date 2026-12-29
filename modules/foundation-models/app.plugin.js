// Private Cloud Compute entitlement, behind a flag that defaults off (goodparts-8kk).
//
// PCC needs the managed entitlement com.apple.developer.private-cloud-compute, which Apple grants
// per app; it was granted to the app's earlier App ID on 2026-11-02 and must be requested again for
// ch.prokes.roster.
// A build that claims an entitlement its provisioning profile lacks fails to sign, so the
// entitlement is written only when asked for: the plugin option `privateCloudCompute: true`, or
// the environment variable ROSTER_PCC_ENTITLEMENT=1. The `testflight` and `production` EAS profiles
// set it; the development and preview profiles leave it off, so their ad-hoc profiles keep signing.
//
// The same flag writes RosterPrivateCloudComputeEntitled into Info.plist. The native module reads
// it and refuses PCC with `entitlementMissing` before touching the model, because an unentitled
// PCC respond() can trap the process on iOS instead of throwing.
//
// The nightly BGProcessingTask (goodparts-7si) needs its identifier in
// BGTaskSchedulerPermittedIdentifiers and the `processing` background mode; both are written
// unconditionally. The identifier is the production name: the list lives in Info.plist, so a
// rename later costs a store build, and the probe task and the real nightly run are one task.
//
// `expo/config-plugins` is required lazily, as in apps/goodparts/plugins: the pure half is what
// the tests use.

const PCC_ENTITLEMENT = 'com.apple.developer.private-cloud-compute';
const INFO_PLIST_KEY = 'RosterPrivateCloudComputeEntitled';
const ENV_FLAG = 'ROSTER_PCC_ENTITLEMENT';
/** Mirrors `nightlyTaskIdentifier` in ios/Core/NightlyTaskLog.swift; plugin.test.ts pins them together. */
const NIGHTLY_TASK_IDENTIFIER = 'ch.prokes.roster.nightly';

// The local store's data-protection class (goodparts-82q; coordinator decision 2026-11-02): files are
// encrypted at rest and unreadable before the first unlock after boot, yet readable while the
// phone is locked, which the nightly task needs. One constant, so tightening it to
// NSFileProtectionComplete is a one-line change (extraction would then run on app open only).
// ios/Core/DirectoryProtection.swift mirrors the value; plugin.test.ts holds them together.
//
// The entitlement is written unless the plugin option `dataProtection: false` says otherwise
// (goodparts-oak6). The sideload variant says so: a free Personal Team's profile does not carry
// the Data Protection capability, and Xcode refused to sign the build that claimed it on
// 2026-11-06. Nothing is lost there: the class is iOS's default for an app's files, and
// DirectoryProtection.swift sets it on the store directory as a file attribute either way.
const DATA_PROTECTION_ENTITLEMENT = 'com.apple.developer.default-data-protection';
const DATA_PROTECTION_CLASS = 'NSFileProtectionCompleteUntilFirstUserAuthentication';
const PROCESSING_MODE = 'processing';

/** Pure: whether this build claims the entitlement. The option wins; else the env flag; else off. */
function isPrivateCloudComputeEnabled(options, env) {
  if (options && typeof options.privateCloudCompute === 'boolean') return options.privateCloudCompute;
  return (env || {})[ENV_FLAG] === '1';
}

/** Pure: whether this build claims the data-protection entitlement. Only the option turns it off. */
function isDataProtectionEnabled(options) {
  return !(options && options.dataProtection === false);
}

/** Pure: the entitlements with each key present only when its build claims it. */
function applyEntitlements(entitlements, enabled, dataProtection = true) {
  const out = { ...entitlements };
  if (enabled) out[PCC_ENTITLEMENT] = true;
  else delete out[PCC_ENTITLEMENT];
  if (dataProtection) out[DATA_PROTECTION_ENTITLEMENT] = DATA_PROTECTION_CLASS;
  else delete out[DATA_PROTECTION_ENTITLEMENT];
  return out;
}

/** Pure: the Info.plist with the flag the native module reads. */
function applyInfoPlist(infoPlist, enabled) {
  return { ...infoPlist, [INFO_PLIST_KEY]: enabled };
}

/** Pure: adds a value to a plist array key once, without touching the input. */
function appendOnce(list, value) {
  const current = Array.isArray(list) ? list : [];
  return current.includes(value) ? current : [...current, value];
}

/** Pure: the Info.plist with the nightly task permitted and the processing background mode on. */
function applyBackgroundTask(infoPlist) {
  return {
    ...infoPlist,
    BGTaskSchedulerPermittedIdentifiers: appendOnce(infoPlist.BGTaskSchedulerPermittedIdentifiers, NIGHTLY_TASK_IDENTIFIER),
    UIBackgroundModes: appendOnce(infoPlist.UIBackgroundModes, PROCESSING_MODE),
  };
}

function withRosterFoundationModels(config, options) {
  const { withEntitlementsPlist, withInfoPlist } = require('expo/config-plugins');
  const enabled = isPrivateCloudComputeEnabled(options, process.env);
  const dataProtection = isDataProtectionEnabled(options);
  config = withEntitlementsPlist(config, (config) => {
    config.modResults = applyEntitlements(config.modResults, enabled, dataProtection);
    return config;
  });
  return withInfoPlist(config, (config) => {
    config.modResults = applyBackgroundTask(applyInfoPlist(config.modResults, enabled));
    return config;
  });
}

module.exports = withRosterFoundationModels;
module.exports.isPrivateCloudComputeEnabled = isPrivateCloudComputeEnabled;
module.exports.isDataProtectionEnabled = isDataProtectionEnabled;
module.exports.applyEntitlements = applyEntitlements;
module.exports.applyInfoPlist = applyInfoPlist;
module.exports.applyBackgroundTask = applyBackgroundTask;
module.exports.NIGHTLY_TASK_IDENTIFIER = NIGHTLY_TASK_IDENTIFIER;
module.exports.PCC_ENTITLEMENT = PCC_ENTITLEMENT;
module.exports.DATA_PROTECTION_ENTITLEMENT = DATA_PROTECTION_ENTITLEMENT;
module.exports.DATA_PROTECTION_CLASS = DATA_PROTECTION_CLASS;
module.exports.INFO_PLIST_KEY = INFO_PLIST_KEY;
module.exports.ENV_FLAG = ENV_FLAG;
