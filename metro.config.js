// Sentry's Metro config, not Expo's default (goodparts-3gt.3).
//
// `getSentryExpoConfig` wraps `expo/metro-config`'s `getDefaultConfig` and stamps a debug ID into
// the JS bundle, so an uploaded source map has something to match. Without it every release stack
// trace stays minified, silently (Simple Rituals found this in build 21; its metro.config.js).
// Source map upload itself is off until the roster project has a Sentry auth token in EAS:
// SENTRY_DISABLE_AUTO_UPLOAD in every eas.json profile.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
