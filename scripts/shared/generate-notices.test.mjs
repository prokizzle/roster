import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  LICENSE_FILE_PATTERN,
  buildNotices,
  findLicenseText,
  shipsToUsers,
} from './generate-notices.mjs';

/** A throwaway node_modules tree. Each entry is [packageName, {filename: contents}]. */
function modulesFixture(entries) {
  const root = mkdtempSync(path.join(tmpdir(), 'notices-'));
  for (const [name, files] of entries) {
    const dir = path.join(root, name);
    mkdirSync(dir, { recursive: true });
    for (const [file, contents] of Object.entries(files)) {
      writeFileSync(path.join(dir, file), contents, 'utf8');
    }
  }
  return root;
}

const pkg = (name, over = {}) => ({
  name,
  version: '1.0.0',
  license: 'MIT',
  dev: false,
  optional: false,
  devOptional: false,
  ...over,
});

describe('LICENSE_FILE_PATTERN', () => {
  it('is pinned, because every coverage number quoted about this repo is an artifact of the matcher', () => {
    for (const name of ['LICENSE', 'LICENCE', 'license', 'LICENSE.md', 'LICENSE.txt', 'COPYING', 'NOTICE']) {
      assert.ok(LICENSE_FILE_PATTERN.test(name), `${name} should match`);
    }
    for (const name of ['LICENSE-MIT-ONLY-README', 'package.json', 'index.js', 'licenses.js']) {
      assert.equal(LICENSE_FILE_PATTERN.test(name), false, `${name} should not match`);
    }
  });
});

describe('shipsToUsers', () => {
  it('excludes packages strictly inside the devDependencies tree', () => {
    assert.equal(shipsToUsers(pkg('jest', { dev: true })), false);
  });

  it('includes optional and devOptional packages, because a production install can pull them in', () => {
    assert.equal(shipsToUsers(pkg('fsevents', { optional: true })), true);
    assert.equal(shipsToUsers(pkg('babel-preset-current-node-syntax', { devOptional: true })), true);
    assert.equal(shipsToUsers(pkg('react')), true);
  });
});

describe('findLicenseText', () => {
  it('reads the license file from the package root', () => {
    const root = modulesFixture([['a', { LICENSE: 'MIT text for a\n' }]]);
    assert.equal(findLicenseText(root, 'a'), 'MIT text for a');
  });

  it('prefers a plain LICENSE over other matches, deterministically', () => {
    const root = modulesFixture([['a', { 'LICENSE.md': 'markdown', LICENSE: 'plain', NOTICE: 'notice' }]]);
    assert.equal(findLicenseText(root, 'a'), 'plain');
  });

  it('handles scoped package directories', () => {
    const root = modulesFixture([['@scope/b', { LICENSE: 'scoped text' }]]);
    assert.equal(findLicenseText(root, '@scope/b'), 'scoped text');
  });

  it('returns null when the package ships no license file, rather than inventing one', () => {
    const root = modulesFixture([['a', { 'package.json': '{}' }]]);
    assert.equal(findLicenseText(root, 'a'), null);
  });

  it('returns null for a package that is not installed', () => {
    assert.equal(findLicenseText(modulesFixture([]), 'missing'), null);
  });
});

describe('buildNotices', () => {
  it('deduplicates identical license texts and points packages at the shared id', () => {
    const root = modulesFixture([
      ['a', { LICENSE: 'same text' }],
      ['b', { LICENSE: 'same text' }],
      ['c', { LICENSE: 'different' }],
    ]);
    const notices = buildNotices([pkg('a'), pkg('b'), pkg('c')], root);
    assert.equal(Object.keys(notices.texts).length, 2);
    const [a, b, c] = notices.packages;
    assert.equal(a.text, b.text);
    assert.notEqual(a.text, c.text);
    assert.equal(notices.texts[a.text], 'same text');
  });

  it('omits dev-only packages entirely', () => {
    const root = modulesFixture([
      ['ships', { LICENSE: 'x' }],
      ['tooling', { LICENSE: 'y' }],
    ]);
    const notices = buildNotices([pkg('ships'), pkg('tooling', { dev: true })], root);
    assert.deepEqual(
      notices.packages.map((p) => p.name),
      ['ships'],
    );
  });

  it('lists packages with no license text explicitly instead of dropping them', () => {
    const root = modulesFixture([['silent', { 'package.json': '{}' }]]);
    const notices = buildNotices([pkg('silent', { license: 'Apache-2.0' })], root);
    assert.equal(notices.packages[0].text, null);
    assert.deepEqual(notices.withoutText, [{ name: 'silent', version: '1.0.0', license: 'Apache-2.0' }]);
  });

  it('is stable across runs and independent of input order', () => {
    const root = modulesFixture([
      ['a', { LICENSE: 'ta' }],
      ['b', { LICENSE: 'tb' }],
    ]);
    const forward = buildNotices([pkg('a'), pkg('b')], root);
    const reverse = buildNotices([pkg('b'), pkg('a')], root);
    assert.deepEqual(forward, reverse);
    assert.deepEqual(JSON.stringify(forward), JSON.stringify(buildNotices([pkg('a'), pkg('b')], root)));
  });

  it('reports the coverage split, so the number is never quoted without its matcher', () => {
    const root = modulesFixture([
      ['has', { LICENSE: 'x' }],
      ['hasnt', { 'package.json': '{}' }],
    ]);
    const notices = buildNotices([pkg('has'), pkg('hasnt')], root);
    assert.deepEqual(notices.coverage, { packages: 2, withText: 1, withoutText: 1, uniqueTexts: 1 });
  });
});
