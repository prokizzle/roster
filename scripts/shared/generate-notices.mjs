#!/usr/bin/env node
/**
 * Generates the third-party license notices data an app's acknowledgements screen renders.
 *
 * MIT, BSD and ISC all require their copyright and license text to go out with the binary, and
 * Apache-2.0 additionally requires NOTICE propagation. Three apps here ship as store binaries
 * bundling roughly a thousand npm packages each, and none of them shows any of it (GOO-578).
 *
 * This reads the inventory `check-licenses.mjs --inventory` already produces, then harvests the
 * license TEXT from `node_modules` on disk. The text is the part no lockfile records — the field
 * union across every tracked lockfile here has `license` and nothing else — so unlike the license
 * gate this needs an install to run.
 *
 * WHY THIS IS NOT AN NPM SCRIPT. `package.json`'s `scripts` field is an Expo fingerprint input,
 * so adding one would change the runtime version and cut OTA to every shipped build until a new
 * store binary ships. Same reason `play-status.mjs` and `play-promote.mjs` are invoked directly.
 * The generated JSON is fingerprint-safe: only config-REFERENCED assets are fingerprint sources,
 * and this lands under `src/`, which contributes nothing. It must be CHECKED IN rather than
 * gitignored, because `apps/goodparts/.gitignore` IS a fingerprint source.
 *
 * USAGE
 *   node scripts/generate-notices.mjs --lockfile apps/goodparts/package-lock.json \
 *     --modules apps/goodparts/node_modules --out apps/goodparts/src/data/third-party-notices.json
 *   node scripts/generate-notices.mjs ... --check   # exit 1 if the checked-in file is stale
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { electedLicense, inventory } from './check-licenses.mjs';

/**
 * Which filenames count as license text, pinned deliberately.
 *
 * Every coverage figure anyone quotes about this repository is an artifact of this rule: the
 * same GoodParts tree yields 925, 926 or 910 packages "with a license file" under three
 * plausible matchers. So the matcher IS the definition, and it lives here rather than in a
 * reviewer's head. `@callstack/licenses` uses `LICEN{S,C}E{.md,}`, which misses 26 of
 * GoodParts' production packages; this is deliberately broader and also takes COPYING and
 * NOTICE, the two other conventional names carrying required text.
 */
/** Between two licences shipped by one package, in the joined text a notices screen shows. */
const TEXT_SEPARATOR = '\n\n----------\n\n';

export const LICENSE_FILE_PATTERN =
  /^(?!.*\.(js|mjs|cjs|jsx|ts|tsx|json|map|py|rb|sh|ya?ml|lock)$)(LICEN[CS]E|COPYING)([._-].*)?$/i;

/**
 * NOTICE is deliberately NOT in that pattern.
 *
 * Apache-2.0 section 4(d) attaches to the NOTICE the UPSTREAM Work publishes, and npm tarballs
 * routinely omit one the repository does publish — so a tarball NOTICE is not the authority.
 * scripts/apache-notice-sweep.json settles that question per upstream (GOO-642) and the text is
 * merged in separately. Matching NOTICE here would also duplicate xcode's notice into its
 * licence text, since xcode ships both. Verified against this tree: no package relies on a
 * NOTICE for its licence text, so excluding it loses nothing.
 *
 * Widening for suffixes also widened it into SOURCE files: a package shipping
 * `license-check.js` would otherwise have its build script read as licence text. The negative
 * lookahead excludes code extensions, and the tree confirms that costs nothing — zero files
 * matching the suffix pattern carry one.
 *
 * The SUFFIX half of the pattern (`[._-]`) is what the older `(\.[^.]*)?` missed: it allowed an
 * extension but not a suffix, so `LICENSE-MIT` and `LICENSE-MIT.txt` did not match and 13
 * packages in this tree — css.escape, emoji-regex, jsesc, ignore, the four
 * unicode-*-ecmascript packages and others, every one MIT — were recorded as shipping no
 * licence text at all while the text sat in the tarball.
 */

/**
 * Does this package reach a user's device?
 *
 * `dev` means strictly inside the devDependencies tree, so it is never installed by a production
 * install and never bundled. Everything else is included, and that is deliberately the
 * over-inclusive side of the line: `optional` and `devOptional` packages CAN be pulled in by a
 * production install (devOptional means a package is both a dev dependency and an optional
 * dependency of a non-dev dependency — 173 of GoodParts' 1057). Attributing a package that did
 * not ship is harmless; omitting one that did is the license violation this exists to prevent.
 */
export function shipsToUsers(pkg) {
  return pkg.dev !== true && !isHostBinary(pkg);
}

/**
 * A package npm restricts to particular host platforms or architectures.
 *
 * These are build-machine native binaries — `fsevents`, `lightningcss-darwin-arm64`,
 * `@sentry/cli-linux-x64` and the like. Only ONE variant of each is ever installed, chosen by
 * the machine running `npm ci`, so including them made this file depend on WHO GENERATED IT:
 * generated on darwin it carried license text for `lightningcss-darwin-arm64`, and the same
 * command on CI's linux runner produced a different file and failed the staleness gate. That is
 * the flapping a staleness check cannot tolerate.
 *
 * They are also not app content. The app bundle is JS plus compiled iOS and Android code; a
 * `.node` binary for the build host never reaches a device. Note the constraint list DOES
 * include `android` (`lightningcss-android-arm64`, `@sentry/cli-linux-arm64`), so "npm os never
 * names an app target" would be the wrong reason to exclude them — the right reason is that
 * they are host tooling for CSS transforms and sourcemap upload, which run at build time.
 *
 * Excluded rather than dropped: every one is listed under `platformSpecific` in the output, so
 * if one ever does become app content it is visible in the file rather than silently absent.
 */
export function isHostBinary(pkg) {
  return (Array.isArray(pkg.os) && pkg.os.length > 0) || (Array.isArray(pkg.cpu) && pkg.cpu.length > 0);
}

/**
 * The license text a package ships at its own root, or null. Never guesses from the `license` id.
 *
 * Takes the package's LOCKFILE PATH, not its name. A nested install (`node_modules/expo/
 * node_modules/@expo/cli`) shares its name with a possibly-different top-level version, and
 * resolving by name attached the wrong copy's license text to it — or found nothing, which is
 * how `@expo/cli` came back textless despite shipping a license. 157 entries in this app's
 * lockfile are nested.
 */
export function findLicenseText(packageRoot, lockfilePath) {
  const dir = path.resolve(packageRoot, lockfilePath);
  if (!existsSync(dir)) return null;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  // EVERY matching file, not the best one. Three packages in this tree ship more than one and in
  // all three the contents genuinely differ: @bcoe/v8-coverage carries LICENSE.md (MIT, Charles
  // Samborski) AND LICENSE.txt (ISC-style, "Contributors") — two grants from two holders — and
  // @expo-google-fonts/material-symbols carries the MIT wrapper AND the Apache-2.0 font licence
  // its `MIT AND Apache-2.0` declaration is conjunctive about. Picking one dropped the other's
  // attribution silently.
  const names = entries
    .filter((e) => e.isFile() && LICENSE_FILE_PATTERN.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0));

  const seen = new Set();
  const texts = [];
  for (const name of names) {
    let text;
    try {
      text = readFileSync(path.join(dir, name), 'utf8').trim();
    } catch {
      // Unreadable is the same as absent here; if nothing readable remains the package still
      // lands in withoutText, so the gap stays visible rather than being silently closed.
      continue;
    }
    // Deduped by CONTENT, so a package shipping the same body as LICENSE and LICENSE.md is not
    // quoted twice, while genuinely different licences are all kept.
    if (text.length === 0 || seen.has(text)) continue;
    seen.add(text);
    texts.push(text);
  }
  if (texts.length === 0) return null;
  return texts.join(TEXT_SEPARATOR);
}

/**
 * Licences for third-party code VENDORED inside a package, below its own root (GOO-646).
 *
 * findLicenseText answers "what licence does this package publish?" at the package root. That
 * structurally misses code a package copies in from elsewhere -- expo-updates' bspatch (BSD-2-Clause,
 * Colin Percival), expo-router's react-helmet-async (Apache-2.0, The New York Times Company) -- each
 * a distinct attribution owed to a distinct holder.
 *
 * WHICH COUNT AS SHIPPED. Every licence file below a shipped package's root, with no path
 * exclusions. That is the same over-inclusive line shipsToUsers draws, for the same reason:
 * attributing code that did not ship is harmless, omitting code that did is the violation. The
 * worry that made this hard to scope -- that a recursive scan would drown in test fixtures,
 * examples and bundled samples -- was MEASURED against apps/goodparts on 2026-09-18 rather than
 * assumed: 902 shipped packages, 9 licence files below a root, in 8 packages, and not one under a
 * test, fixture, example or docs path. Two of the nine duplicate text the package is already
 * attributed with and are dropped below: @bcoe/v8-coverage's dist/lib/LICENSE.md matches its own
 * root licence, and @react-native/debugger-frontend's dist/third-party/LICENSE matches the text the
 * upstream sweep supplies for it, since its root ships none. The other seven, in six packages,
 * are real.
 * A platform-specific file counts too: expo-updates' bzip2 is Android-only native source, but this
 * document serves both platforms, and over-attributing on iOS costs nothing. If the count ever
 * jumps, `coverage.vendored` in the checked-in file moves with it, so it surfaces in review.
 *
 * DETERMINISTIC AND HOST-INDEPENDENT, the generator's standing guarantee (GOO-640): symlinks are
 * never followed, so nothing outside the package can be reached; a nested node_modules is skipped,
 * because a nested install is its own package with its own entry; and results are sorted by path
 * by code point, so directory-listing order cannot leak into the output.
 *
 * Deduplicated by CONTENT against the text the package is attributed with -- its tarball root or,
 * failing that, the upstream sweep -- and against each other, so no licence is attributed twice.
 */
export function findVendoredLicences(packageRoot, lockfilePath, attributedText) {
  const dir = path.resolve(packageRoot, lockfilePath);
  if (!existsSync(dir)) return [];

  const found = [];
  const walk = (absolute, relative) => {
    let entries;
    try {
      entries = readdirSync(absolute, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue;
        walk(path.join(absolute, entry.name), child);
      } else if (entry.isFile() && relative && LICENSE_FILE_PATTERN.test(entry.name)) {
        found.push(child);
      }
    }
  };
  walk(dir, '');
  found.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  // Compared against the text the package is ACTUALLY attributed with, which is not always the
  // tarball's: a package shipping no root licence gets its text from the upstream sweep, and that
  // can be the very file it vendors. @react-native/debugger-frontend is exactly that case, and
  // comparing against the tarball root alone attributed it twice. Callers that have resolved the
  // text pass it; otherwise the tarball root is the best available answer.
  const alreadyAttributed =
    attributedText === undefined ? findLicenseText(packageRoot, lockfilePath) : attributedText;
  const seen = new Set(alreadyAttributed === null ? [] : alreadyAttributed.split(TEXT_SEPARATOR));
  const vendored = [];
  for (const relative of found) {
    let text;
    try {
      text = readFileSync(path.join(dir, relative), 'utf8').trim();
    } catch {
      continue;
    }
    if (text.length === 0 || seen.has(text)) continue;
    seen.add(text);
    vendored.push({ path: relative, text });
  }
  return vendored;
}

const textId = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/** The key an Apache-2.0 NOTICE override is recorded under. */
const noticeKey = (pkg) => `${pkg.name}@${pkg.version}`;

/**
 * Overrides whose package@version is not in the shipped set any more.
 *
 * Apache-2.0 section 4(d) obliges propagating the NOTICE of the version actually distributed, and
 * an upstream can add, change or drop one between releases. Keying on name@version means a bump
 * simply stops matching — which is the safe direction, but it would be silent. This makes it
 * loud: a stale key means the recorded sweep describes something no longer shipped, and the
 * upstream needs re-checking at the new version.
 */
export function staleLicenceKeys(packages, overrides) {
  const shipped = new Set(packages.filter(shipsToUsers).map(noticeKey));
  return Object.keys(overrides)
    .filter((key) => !shipped.has(key))
    .sort();
}

export function staleNoticeKeys(packages, overrides) {
  const shipped = new Set(packages.filter(shipsToUsers).map(noticeKey));
  return Object.keys(overrides)
    .filter((key) => !shipped.has(key))
    .sort();
}

/**
 * Builds the notices document. Texts are deduplicated — the same MIT body appears hundreds of
 * times across a tree, and shipping one copy per package would multiply ~500 KB by a thousand.
 */
export function buildNotices(packages, packageRoot, noticeOverrides = {}, licenceOverrides = {}) {
  const shipped = packages.filter(shipsToUsers);
  const platformSpecific = packages
    .filter((pkg) => pkg.dev !== true && isHostBinary(pkg))
    .map((pkg) => ({ name: pkg.name, version: pkg.version, license: pkg.license, os: pkg.os, cpu: pkg.cpu }));
  const texts = {};
  const entries = [];
  const withoutText = [];
  for (const pkg of shipped) {
    // The tarball first. It is what was actually distributed to us, so it is the better source
    // whenever it has one; an upstream capture only fills a package that ships nothing.
    let text = findLicenseText(packageRoot, pkg.path);
    let textFrom = null;
    if (text === null) {
      // Swept from upstream (GOO-644). 50 of the 59 packages with a live attribution duty ship
      // no licence file at all, and MIT requires the COPYRIGHT NOTICE reproduced — which is the
      // part a canonical SPDX body does not carry, so it has to come from the real repository.
      const captured = licenceOverrides[noticeKey(pkg)];
      if (captured) {
        text = captured.text;
        textFrom = captured.upstream;
      }
    }
    let id = null;
    // The ELECTED license, not the raw expression. A notices screen printing
    // "node-forge — (BSD-3-Clause OR GPL-2.0)" tells the reader nothing about which grant this
    // product relies on; the election is recorded and reviewed in LICENSE_CHOICES (GOO-641).
    const license = electedLicense(pkg);
    if (text === null) {
      withoutText.push({ name: pkg.name, version: pkg.version, license });
    } else {
      id = textId(text);
      texts[id] = text;
    }
    // Apache-2.0 section 4(d): propagate the upstream NOTICE when the Work includes one. Which
    // upstreams do is recorded in scripts/apache-notice-sweep.json — 1 of 23 for this tree — and
    // cannot be answered from the installed tarball, which usually omits it.
    const notice = noticeOverrides[noticeKey(pkg)]?.text ?? null;
    // Code vendored inside the package, each licence under its own holder (GOO-646). Held apart
    // from `text` rather than joined into it, because it is not the package's licence:
    // expo-router is MIT, the react-helmet-async inside it is Apache-2.0 from someone else.
    const vendored = findVendoredLicences(packageRoot, pkg.path, text).map((v) => {
      const vendoredId = textId(v.text);
      texts[vendoredId] = v.text;
      return { path: v.path, text: vendoredId };
    });
    entries.push({ name: pkg.name, version: pkg.version, license, notice, text: id, textFrom, vendored });
  }
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const byNameVersion = (a, b) => compare(a.name, b.name) || compare(a.version, b.version);
  entries.sort(byNameVersion);
  withoutText.sort(byNameVersion);
  platformSpecific.sort(byNameVersion);
  return {
    coverage: {
      packages: entries.length,
      withText: entries.length - withoutText.length,
      withoutText: withoutText.length,
      uniqueTexts: Object.keys(texts).length,
      platformSpecific: platformSpecific.length,
      notices: entries.filter((e) => e.notice !== null).length,
      vendored: entries.reduce((sum, e) => sum + e.vendored.length, 0),
    },
    platformSpecific,
    packages: entries,
    // Sorted so the JSON is byte-stable; a regenerated file must diff cleanly (GOO-640).
    texts: Object.fromEntries(Object.keys(texts).sort(compare).map((k) => [k, texts[k]])),
    withoutText,
  };
}

function arg(argv, name) {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

function main(argv) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const lockfile = arg(argv, 'lockfile');
  const modules = arg(argv, 'modules');
  const out = arg(argv, 'out');
  if (!lockfile || !modules || !out) {
    process.stderr.write('usage: generate-notices.mjs --lockfile <path> --modules <path> --out <path> [--check]\n');
    process.exit(1);
  }
  const modulesDir = path.resolve(root, modules);
  if (!existsSync(modulesDir)) {
    process.stderr.write(
      `${modules} does not exist. License text lives in node_modules and no lockfile records it, so this needs an install first.\n`,
    );
    process.exit(1);
  }
  const label = path.relative(root, path.resolve(root, lockfile));
  const text = readFileSync(path.resolve(root, lockfile), 'utf8');
  const [surface] = inventory([{ label, text }]).lockfiles;
  // The recorded Apache-2.0 NOTICE sweep (GOO-642). Its verdicts are per UPSTREAM, because
  // section 4(d) only bites when the upstream Work includes a NOTICE — and that cannot be read
  // off the installed tarball, which usually omits one the repository does publish.
  const sweep = JSON.parse(readFileSync(path.join(root, 'scripts/apache-notice-sweep.json'), 'utf8'));
  const overrides = sweep.notices ?? {};

  // Licence text swept from upstream for packages that ship none (GOO-644).
  const licences = JSON.parse(readFileSync(path.join(root, 'scripts/licence-text-sweep.json'), 'utf8')).texts ?? {};

  const staleLicences = staleLicenceKeys(surface.packages, licences);
  if (staleLicences.length > 0) {
    process.stderr.write(
      `The licence-text sweep records ${staleLicences.join(', ')}, no longer in the shipped set.\n` +
        'Attribution applies to the version actually distributed, so re-check those upstreams at the\n' +
        'installed version and update scripts/licence-text-sweep.json.\n',
    );
    process.exit(1);
  }

  const stale = staleNoticeKeys(surface.packages, overrides);
  if (stale.length > 0) {
    process.stderr.write(
      `The NOTICE sweep records ${stale.join(', ')}, which is no longer in the shipped set.\n` +
        'Apache-2.0 4(d) applies to the version actually distributed, so re-check that upstream at the\n' +
        'installed version and update scripts/apache-notice-sweep.json.\n',
    );
    process.exit(1);
  }

  // Lockfile paths are relative to the app root, which is node_modules' parent.
  const notices = buildNotices(surface.packages, path.dirname(modulesDir), overrides, licences);
  const document = `${JSON.stringify({ lockfile: label, ...notices }, null, 2)}\n`;
  const outPath = path.resolve(root, out);

  if (argv.includes('--check')) {
    const current = existsSync(outPath) ? readFileSync(outPath, 'utf8') : '';
    if (current === document) {
      process.stdout.write(`${out} is up to date (${notices.coverage.packages} packages).\n`);
      return;
    }
    process.stderr.write(`${out} is stale. Regenerate it with the same command without --check.\n`);
    process.exitCode = 1;
    return;
  }

  writeFileSync(outPath, document, 'utf8');
  const { packages, withText, withoutText, uniqueTexts, notices: noticeCount } = notices.coverage;
  process.stdout.write(
    `${out}: ${packages} shipped packages, ${withText} with license text, ${withoutText} without, ` +
      `${uniqueTexts} unique texts, ${noticeCount} Apache NOTICE(s), ` +
      `${notices.packages.filter((p) => p.textFrom).length} swept from upstream.\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
