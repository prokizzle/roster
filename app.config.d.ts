// Types for app.config.js (goodparts-oak6). Expo calls the default export; the tests use the rest.
type ExpoConfig = Record<string, any>;

declare const configure: {
  ({ config }: { config: ExpoConfig }): ExpoConfig;
  applyVariant(config: ExpoConfig, env: Record<string, string | undefined>): ExpoConfig;
  VARIANT_FLAG: 'ROSTER_VARIANT';
  SIDELOAD_BUNDLE_IDENTIFIER: 'com.feelingmindful.roster.sideload';
  FOUNDATION_MODELS_PLUGIN: './modules/foundation-models/app.plugin.js';
  SENTRY_PLUGIN: '@sentry/react-native/expo';
};

export = configure;
