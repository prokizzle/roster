// The Roster's config is app.json; this file adds one variant on top of it (goodparts-oak6,
// decision 012). With ROSTER_VARIANT unset it returns app.json as it is, so the store build's
// config, and the Expo fingerprint computed from it, do not move.
//
// ROSTER_VARIANT=sideload is the personal build Nick signs in Xcode with a free Personal Team:
//   - its own bundle id, because com.feelingmindful.roster belongs to the paid team's App ID;
//   - no appleTeamId, so Xcode offers the Personal Team instead of a team the account has left;
//   - EAS Update off: the build is installed from Xcode and re-signed from Xcode;
//   - Private Cloud Compute off through the plugin option, which wins over ROSTER_PCC_ENTITLEMENT:
//     the entitlement is granted to the paid team's App ID only, and the sideload runs on-device;
//   - Data Protection off through the plugin option too: a Personal Team profile does not carry
//     that capability, and Xcode refused the claim on 2026-11-06. The store keeps its class: it is
//     iOS's default for app files and DirectoryProtection.swift sets it as a file attribute;
//   - no Sentry config plugin: it adds an Xcode upload phase that needs an auth token the machine
//     does not have, and the sideload carries no EXPO_PUBLIC_SENTRY_DSN anyway.
// The paywall is turned off separately, at bundle time, by EXPO_PUBLIC_ROSTER_FREE_EPISODES=1
// (src/config/free-episodes.ts); scripts/sideload-prebuild.mjs sets both.
//
// Pure: `applyVariant` is what src/config/app-config.test.ts exercises.

const VARIANT_FLAG = 'ROSTER_VARIANT';
const SIDELOAD = 'sideload';
const SIDELOAD_BUNDLE_IDENTIFIER = 'com.feelingmindful.roster.sideload';
const FOUNDATION_MODELS_PLUGIN = './modules/foundation-models/app.plugin.js';
const SENTRY_PLUGIN = '@sentry/react-native/expo';

function isPlugin(entry, name) {
  return entry === name || (Array.isArray(entry) && entry[0] === name);
}

/** The sideload variant of a config, as a new object; the input is not touched. */
function sideloadVariant(config) {
  const { appleTeamId: _appleTeamId, ...ios } = config.ios;
  const plugins = config.plugins
    .filter((entry) => !isPlugin(entry, SENTRY_PLUGIN))
    .map((entry) => (isPlugin(entry, FOUNDATION_MODELS_PLUGIN) ? [FOUNDATION_MODELS_PLUGIN, { privateCloudCompute: false, dataProtection: false }] : entry));
  return {
    ...config,
    ios: { ...ios, bundleIdentifier: SIDELOAD_BUNDLE_IDENTIFIER },
    android: { ...config.android, package: SIDELOAD_BUNDLE_IDENTIFIER },
    updates: { enabled: false },
    plugins,
  };
}

/** Pure: the config for the variant `env` names, or `config` itself when it names none. */
function applyVariant(config, env) {
  const variant = (env || {})[VARIANT_FLAG] || '';
  if (variant === '') return config;
  if (variant === SIDELOAD) return sideloadVariant(config);
  throw new Error(`${VARIANT_FLAG}=${variant} is not a Roster variant; unset it, or use ${VARIANT_FLAG}=${SIDELOAD}`);
}

module.exports = ({ config }) => applyVariant(config, process.env);
module.exports.applyVariant = applyVariant;
module.exports.VARIANT_FLAG = VARIANT_FLAG;
module.exports.SIDELOAD_BUNDLE_IDENTIFIER = SIDELOAD_BUNDLE_IDENTIFIER;
module.exports.FOUNDATION_MODELS_PLUGIN = FOUNDATION_MODELS_PLUGIN;
module.exports.SENTRY_PLUGIN = SENTRY_PLUGIN;
