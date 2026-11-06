import Constants from 'expo-constants';

/**
 * The version Settings shows (goodparts-5uod), read at runtime from the config the build embedded,
 * so it is whatever app.json said when the binary was built: the store build sets it then. Never a
 * constant here, which would show the repo's version in every build.
 *
 * expo-constants is not declared in package.json on purpose: `expo` depends on it and links it
 * already, and declaring it moves the fingerprint (measured: a0faff2… to 333d9a4…), which would
 * cut OTA to shipped builds. Null when the config carries no version.
 */
export function appVersion(): string | null {
  const version = Constants.expoConfig?.version;
  return typeof version === 'string' && version.length > 0 ? version : null;
}
