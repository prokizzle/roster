const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

module.exports = function withMobileNotices(config) {
  const appRequire = createRequire(path.join(config._internal.projectRoot, 'package.json'));
  const { withXcodeProject, withAndroidManifest, withAppBuildGradle } = appRequire('expo/config-plugins');

  config = withXcodeProject(config, async (mod) => {
    const { collectMobileNotices } = await import('./mobile-notices.mjs');
    const entries = collectMobileNotices(mod.modRequest.projectRoot);
    const manual = entries.map((entry, i) => ({ ...entry, name: `npm-font-${i}` }));
    const rename = Object.fromEntries(entries.map((entry, i) => [`npm-font-${i}`, entry.name]));
    // JSON is YAML 1.2. Keep CocoaPods entries too: a pod can carry additional notices
    // beyond its npm wrapper. LicensePlist reads its acknowledgements at every build.
    fs.writeFileSync(path.join(mod.modRequest.platformProjectRoot, 'license_plist.yml'), JSON.stringify({ manual, rename }, null, 2));
    for (const phase of Object.values(mod.modResults.hash.project.objects.PBXShellScriptBuildPhase)) {
      if (phase.name === '"Generate licenses with LicensePlist"') {
        const command = JSON.parse(phase.shellScript).replaceAll('--add-version-numbers', '--fail-if-missing-license --suppress-opening-directory --add-version-numbers');
        phase.shellScript = JSON.stringify(`${command}\n"\${NODE_BINARY:-node}" "\${SRCROOT}/../../../scripts/check-ios-notices.mjs" "\${SRCROOT}"\n`);
      }
    }
    return mod;
  });

  config = withAndroidManifest(config, async (mod) => {
    const { collectMobileNotices } = await import('./mobile-notices.mjs');
    const entries = collectMobileNotices(mod.modRequest.projectRoot);
    const dir = path.join(mod.modRequest.platformProjectRoot, 'config');
    // These two directories are generated exclusively by react-native-legal. Replace its
    // npm scan (which can fall back to an SPDX name) with the complete captured texts.
    for (const sub of ['libraries', 'licenses']) {
      fs.rmSync(path.join(dir, sub), { recursive: true, force: true });
      fs.mkdirSync(path.join(dir, sub), { recursive: true });
    }
    entries.forEach((entry, i) => {
      const id = `npm-font-${i}`;
      fs.writeFileSync(path.join(dir, 'libraries', `${id}.json`), JSON.stringify({
        uniqueId: id, name: entry.name, artifactVersion: entry.version, licenses: [id],
      }));
      fs.writeFileSync(path.join(dir, 'licenses', `${id}.json`), JSON.stringify({
        hash: id, name: 'License and notices', content: entry.body,
      }));
    });
    for (const [id, license] of Object.entries(require('./mobile-license-sources.json').androidLicenses)) {
      fs.writeFileSync(path.join(dir, 'licenses', `${id}.json`), JSON.stringify(license));
    }
    return mod;
  });
  config = withAppBuildGradle(config, (mod) => {
    const script = fs.readFileSync(path.join(__dirname, 'mobile-notices.gradle'), 'utf8');
    mod.modResults.contents = mod.modResults.contents.replace(/\n\/\/ BEGIN mobile notices[\s\S]*?\/\/ END mobile notices\n?/g, '');
    mod.modResults.contents += `\n// BEGIN mobile notices\n${script}\n// END mobile notices\n`;
    return mod;
  });
  // Expo composes mods in reverse registration order: our writers run after the scanner.
  return appRequire('react-native-legal/app.plugin.js').default(config);
};
