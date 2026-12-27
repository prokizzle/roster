#!/usr/bin/env node
// goodparts-oak6: generate the Xcode project for the personal sideload build (decision 012).
//
// The sideload is the Roster signed by Nick's free Personal Team in Xcode and installed on their
// phone: no App Store, no paid Apple Developer or Expo plan. This script prepares it; Xcode does
// the signing and the install, and only Nick signs in there.
//
// What it does, in order:
//   1. Writes .env.local (gitignored) with the two switches the build reads:
//        ROSTER_VARIANT=sideload              app.config.js: own bundle id, no team, EAS Update off,
//                                             PCC off, no Sentry plugin
//        EXPO_PUBLIC_ROSTER_FREE_EPISODES=1   App.tsx: the episode is free, RevenueCat never configured
//      Expo CLI loads .env.local for `expo prebuild` here and again for the "Bundle React Native
//      code and images" phase Xcode runs, which is where EXPO_PUBLIC_* is inlined. Setting the
//      variables in this shell alone would not reach Xcode.
//      The same file empties ROSTER_PCC_ENTITLEMENT, EXPO_PUBLIC_RC_IOS_KEY and
//      EXPO_PUBLIC_SENTRY_DSN, so a stray .env cannot bring them back (.env.local wins over .env).
//   2. Runs `expo prebuild --platform ios` with those three removed from this process too. Every run
//      regenerates ios/, so the team picked in Xcode is picked again afterwards. Then it puts
//      package.json back as it was: prebuild rewrites the `ios` and `android` scripts to `expo run:*`,
//      and package.json `scripts` is a fingerprint input, so that edit must never be committed.
//      It also writes ios/.xcode.env.local with this node's path, as `expo run:ios` would, so Xcode's
//      bundle phase finds a node that lives under mise rather than on the login PATH, and with
//      EXTRA_PACKAGER_ARGS capping Metro's workers, so the phase's cold bundle survives a Mac that
//      is already swapping.
//   3. Checks the generated project: the sideload bundle id, no entitlement claimed at all (a
//      Personal Team profile carries neither Private Cloud Compute nor Data Protection; Xcode
//      refused the latter on 2026-11-06), the Info.plist flag off, the nightly task permitted,
//      EAS Update off.
//
// usage (from the repo root, after `npm ci`):
//   node scripts/sideload-prebuild.mjs              # regenerate ios/ and run `pod install`
//   node scripts/sideload-prebuild.mjs --no-install # skip `pod install`; for inspecting the output only
//
// Not an npm script ON PURPOSE: package.json `scripts` is a fingerprint input.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENV_LOCAL = join(APP_DIR, '.env.local');
const STRIPPED = ['ROSTER_PCC_ENTITLEMENT', 'EXPO_PUBLIC_RC_IOS_KEY', 'EXPO_PUBLIC_SENTRY_DSN'];
const SIDELOAD_BUNDLE_IDENTIFIER = 'com.feelingmindful.roster.sideload';
const PCC_ENTITLEMENT = 'com.apple.developer.private-cloud-compute';
const DATA_PROTECTION_ENTITLEMENT = 'com.apple.developer.default-data-protection';
const NIGHTLY_TASK_IDENTIFIER = 'com.feelingmindful.roster.nightly';

const ENV_LOCAL_TEXT = `# Written by scripts/sideload-prebuild.mjs (goodparts-oak6). Delete this file to build the store
# configuration again. Expo CLI loads it for prebuild and for Xcode's bundle phase.
ROSTER_VARIANT=sideload
EXPO_PUBLIC_ROSTER_FREE_EPISODES=1
${STRIPPED.map((name) => `${name}=`).join('\n')}
`;

/** The flags this run was given; anything else is a mistake, so say so. */
function parseArgs(argv) {
  const known = new Set(['--no-install']);
  const unknown = argv.filter((a) => !known.has(a));
  if (unknown.length) throw new Error(`unknown argument(s): ${unknown.join(' ')}; this script takes --no-install only`);
  return { install: !argv.includes('--no-install') };
}

/** Problems with the generated ios/ folder; empty when it is the sideload build. */
export function assessPrebuild({ pbxproj, entitlements, infoPlist, expoPlist }) {
  const problems = [];
  const bundleIds = [...pbxproj.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = "?([^";]+)"?;/g)].map((m) => m[1]);
  if (!bundleIds.includes(SIDELOAD_BUNDLE_IDENTIFIER)) problems.push(`the Xcode project does not use ${SIDELOAD_BUNDLE_IDENTIFIER}`);
  if (bundleIds.some((id) => id !== SIDELOAD_BUNDLE_IDENTIFIER)) problems.push(`the Xcode project carries another bundle id: ${bundleIds.filter((id) => id !== SIDELOAD_BUNDLE_IDENTIFIER).join(', ')}`);
  if (/DEVELOPMENT_TEAM = \w+;/.test(pbxproj)) problems.push('the Xcode project names a development team; the sideload leaves that to Xcode');
  for (const key of entitlementKeys(entitlements)) {
    if (key === PCC_ENTITLEMENT) problems.push(`the entitlements claim ${PCC_ENTITLEMENT}; a Personal Team cannot sign it`);
    else if (key === DATA_PROTECTION_ENTITLEMENT) problems.push(`the entitlements claim ${DATA_PROTECTION_ENTITLEMENT}; the Personal Team profile does not carry Data Protection, and the class is the iOS default anyway`);
    else problems.push(`the entitlements claim ${key}; the sideload claims no entitlement at all`);
  }
  if (!/<key>RosterPrivateCloudComputeEntitled<\/key>\s*<false\/>/.test(infoPlist)) problems.push('Info.plist does not say RosterPrivateCloudComputeEntitled = false');
  if (!infoPlist.includes(NIGHTLY_TASK_IDENTIFIER)) problems.push(`Info.plist does not permit ${NIGHTLY_TASK_IDENTIFIER}`);
  if (!/<key>EXUpdatesEnabled<\/key>\s*<false\/>/.test(expoPlist)) problems.push('Supporting/Expo.plist does not turn EAS Update off');
  if (/SentryDsn|SENTRY_AUTH_TOKEN|sentry-cli/.test(pbxproj)) problems.push('the Xcode project still has a Sentry phase');
  return problems;
}

// Xcode's bundle phase runs `expo export:embed --reset-cache`, so Metro cold-starts with one
// transform worker per core (10 on Nick's Mac). On 2026-11-06, with the machine's swap exhausted,
// the kernel killed that bundler ("Killed: 9" in the activity log; Xcode's summary only said
// PhaseScriptExecution failed). react-native-xcode.sh appends EXTRA_PACKAGER_ARGS to the
// export:embed call, so the cap rides in the same file as the node path.
const METRO_MAX_WORKERS = 2;

/** ios/.xcode.env.local: the node Xcode's bundle phase runs, and a cap on Metro's workers. */
export function xcodeEnvLocal(nodePath) {
  return [
    '# Written by scripts/sideload-prebuild.mjs: the node that ran it, for Xcode\'s bundle phase.',
    `export NODE_BINARY=${JSON.stringify(nodePath)}`,
    `# Caps Metro at ${METRO_MAX_WORKERS} workers in the bundle phase (goodparts-oak6): on 2026-11-06 the kernel killed the`,
    '# bundler ("Killed: 9") with swap exhausted; a 10-core Mac otherwise forks 10 transform workers.',
    `export EXTRA_PACKAGER_ARGS="--max-workers ${METRO_MAX_WORKERS}"`,
    '',
  ].join('\n');
}

/** The entitlement keys a generated entitlements plist claims, for the report. */
export function entitlementKeys(entitlements) {
  return [...entitlements.matchAll(/<key>([^<]+)<\/key>/g)].map((m) => m[1]);
}

function main() {
  const { install } = parseArgs(process.argv.slice(2));
  if (!existsSync(join(APP_DIR, 'node_modules'))) throw new Error('run `npm ci` at the repo root first');
  if (!existsSync(join(APP_DIR, 'app.config.js'))) throw new Error('app.config.js is missing; this script needs the sideload variant it defines');

  writeFileSync(ENV_LOCAL, ENV_LOCAL_TEXT);
  console.log(`wrote ${ENV_LOCAL}`);

  const env = { ...process.env, ROSTER_VARIANT: 'sideload', EXPO_PUBLIC_ROSTER_FREE_EPISODES: '1', CI: '1' };
  for (const name of STRIPPED) delete env[name];
  const args = ['expo', 'prebuild', '--platform', 'ios', '--clean', ...(install ? [] : ['--no-install'])];
  console.log(`npx ${args.join(' ')}`);
  const read = (rel) => readFileSync(join(APP_DIR, rel), 'utf8');
  const packageJson = read('package.json');
  const child = spawnSync('npx', args, { cwd: APP_DIR, env, stdio: 'inherit' });
  if (read('package.json') !== packageJson) {
    writeFileSync(join(APP_DIR, 'package.json'), packageJson);
    console.log('restored package.json (prebuild rewrites the ios/android scripts; they are a fingerprint input)');
  }
  if (child.status !== 0) throw new Error(`expo prebuild exited ${child.status ?? child.signal}`);
  writeFileSync(join(APP_DIR, 'ios/.xcode.env.local'), xcodeEnvLocal(process.execPath));

  const entitlements = read('ios/Roster/Roster.entitlements');
  const problems = assessPrebuild({
    pbxproj: read('ios/Roster.xcodeproj/project.pbxproj'),
    entitlements,
    infoPlist: read('ios/Roster/Info.plist'),
    expoPlist: read('ios/Roster/Supporting/Expo.plist'),
  });
  console.log(`entitlements claimed: ${entitlementKeys(entitlements).join(', ') || 'none'}`);
  if (problems.length) {
    for (const p of problems) console.error(`problem: ${p}`);
    throw new Error('the generated project is not the sideload build; see the problems above');
  }
  console.log('sideload project ready: open ios/Roster.xcworkspace in Xcode, pick your Personal Team under Signing & Capabilities, select your iPhone, Run.');
  console.log('see docs/sideload-runbook.md for the install and re-sign steps.');
}

// realpath both sides, as scripts/shared/check-fingerprint.mjs does: import.meta.url is symlink-resolved and
// argv[1] is not, so a run through a symlinked path would otherwise skip main() and exit 0.
const invokedPath = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : null;
if (invokedPath && invokedPath === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
