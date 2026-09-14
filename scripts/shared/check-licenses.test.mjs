import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  EXCEPTIONS,
  NO_LICENSE,
  checkLockfiles,
  isAllowedExpression,
  licenseOf,
  lockfilePackages,
  report,
  trackedLockfiles,
} from './check-licenses.mjs';

const lock = (packages) => JSON.stringify({ lockfileVersion: 3, packages });

describe('isAllowedExpression', () => {
  it('accepts a single allowed identifier', () => {
    assert.equal(isAllowedExpression('MIT'), true);
  });

  it('rejects copyleft identifiers', () => {
    assert.equal(isAllowedExpression('GPL-3.0-only'), false);
    assert.equal(isAllowedExpression('AGPL-3.0-or-later'), false);
  });

  it('accepts an OR when either side is allowed', () => {
    assert.equal(isAllowedExpression('(BSD-3-Clause OR GPL-2.0)'), true);
    assert.equal(isAllowedExpression('GPL-2.0 OR MIT'), true);
  });

  it('rejects an AND when one side is not allowed', () => {
    assert.equal(isAllowedExpression('Apache-2.0 AND LGPL-3.0-or-later'), false);
    assert.equal(isAllowedExpression('MIT AND Apache-2.0'), true);
  });

  it('respects parentheses', () => {
    assert.equal(isAllowedExpression('GPL-2.0 AND (MIT OR ISC)'), false);
    assert.equal(isAllowedExpression('(GPL-2.0 OR MIT) AND ISC'), true);
  });

  it('treats malformed expressions and WITH clauses as not allowed', () => {
    assert.equal(isAllowedExpression('(MIT'), false);
    assert.equal(isAllowedExpression('MIT OR'), false);
    assert.equal(isAllowedExpression('MIT OR OR ISC'), false);
    assert.equal(isAllowedExpression('MIT AND AND ISC'), false);
    assert.equal(isAllowedExpression('OR MIT'), false);
    assert.equal(isAllowedExpression('GPL-2.0 WITH Classpath-exception-2.0'), false);
    assert.equal(isAllowedExpression(NO_LICENSE), false);
  });
});

describe('licenseOf', () => {
  it('reads the string, object and missing forms', () => {
    assert.equal(licenseOf({ license: 'MIT' }), 'MIT');
    assert.equal(licenseOf({ license: { type: 'ISC' } }), 'ISC');
    assert.equal(licenseOf({}), NO_LICENSE);
  });
});

describe('lockfilePackages', () => {
  it('skips the root, links and first-party file: packages, and names nested packages', () => {
    const packages = lockfilePackages(
      lock({
        '': { name: 'app' },
        '../becomingone': { version: '1.0.0' },
        'node_modules/linked': { link: true },
        'node_modules/a': { version: '1.0.0', license: 'MIT' },
        'node_modules/a/node_modules/@scope/b': { version: '2.0.0', license: 'ISC', dev: true },
      }),
    );
    assert.deepEqual(packages, [
      { name: 'a', version: '1.0.0', license: 'MIT', dev: false },
      { name: '@scope/b', version: '2.0.0', license: 'ISC', dev: true },
    ]);
  });

  it('refuses a v1 lockfile instead of reading it as empty', () => {
    const v1 = JSON.stringify({ lockfileVersion: 1, dependencies: { 'gpl-lib': { version: '1.0.0' } } });
    assert.throws(() => lockfilePackages(v1), /unsupported lockfileVersion 1/);
    assert.throws(() => lockfilePackages(JSON.stringify({ dependencies: {} })), /unsupported lockfileVersion undefined/);
  });

  it('refuses a lockfile version newer than v3 even with a packages map', () => {
    const v4 = JSON.stringify({ lockfileVersion: 4, packages: { 'node_modules/a': { version: '1.0.0', license: 'MIT' } } });
    assert.throws(() => lockfilePackages(v4), /unsupported lockfileVersion 4/);
    assert.throws(() => lockfilePackages(JSON.stringify({ lockfileVersion: '3', packages: {} })), /unsupported lockfileVersion "3"/);
  });

  it('refuses a v2+ lockfile with no packages map', () => {
    assert.throws(() => lockfilePackages(JSON.stringify({ lockfileVersion: 3 })), /no `packages` map/);
  });
});

describe('checkLockfiles', () => {
  const exceptions = [{ name: /^mpl-tool$/, license: 'MPL-2.0', lockfiles: ['l'], reason: 'test' }];

  it('reports a package outside the allowlist with its lockfile', () => {
    const { violations } = checkLockfiles(
      [{ label: 'apps/x/package-lock.json', text: lock({ 'node_modules/gpl-lib': { version: '1.2.3', license: 'GPL-3.0' } }) }],
      { exceptions },
    );
    assert.deepEqual(violations, [
      { lockfile: 'apps/x/package-lock.json', name: 'gpl-lib', version: '1.2.3', license: 'GPL-3.0', dev: false },
    ]);
  });

  it('accepts an exception only for the exact license it was reviewed under', () => {
    const reviewed = checkLockfiles(
      [{ label: 'l', text: lock({ 'node_modules/mpl-tool': { version: '1.0.0', license: 'MPL-2.0' } }) }],
      { exceptions },
    );
    assert.deepEqual(reviewed.violations, []);
    assert.deepEqual(reviewed.unusedExceptions, []);

    const relicensed = checkLockfiles(
      [{ label: 'l', text: lock({ 'node_modules/mpl-tool': { version: '2.0.0', license: 'AGPL-3.0' } }) }],
      { exceptions },
    );
    assert.equal(relicensed.violations.length, 1);
  });

  it('accepts an exception only in the lockfiles it was reviewed for', () => {
    const lgpl = [
      { name: /^@img\/sharp-libvips-.+$/, license: 'LGPL-3.0-or-later', lockfiles: ['apps/web/package-lock.json'], reason: 'test' },
    ];
    const pkg = lock({ 'node_modules/@img/sharp-libvips-linux-x64': { version: '1.0.0', license: 'LGPL-3.0-or-later' } });
    const { violations, unusedExceptions } = checkLockfiles(
      [
        { label: 'apps/web/package-lock.json', text: pkg },
        { label: 'apps/mobile/package-lock.json', text: pkg },
      ],
      { exceptions: lgpl },
    );
    assert.deepEqual(violations, [
      {
        lockfile: 'apps/mobile/package-lock.json',
        name: '@img/sharp-libvips-linux-x64',
        version: '1.0.0',
        license: 'LGPL-3.0-or-later',
        dev: false,
      },
    ]);
    assert.deepEqual(unusedExceptions, []);
  });

  it('rejects an exception that names no lockfiles', () => {
    assert.throws(
      () => checkLockfiles([{ label: 'l', text: lock({}) }], { exceptions: [{ name: /^x$/, license: 'MPL-2.0', reason: 'test' }] }),
      /exception \/\^x\$\/ \(MPL-2\.0\) must list the lockfiles it covers/,
    );
  });

  it('lists exceptions that matched nothing', () => {
    const { unusedExceptions } = checkLockfiles([{ label: 'l', text: lock({}) }], { exceptions });
    assert.deepEqual(unusedExceptions, exceptions);
  });

  it('fails closed on an unsupported lockfile, naming it', () => {
    assert.throws(
      () => checkLockfiles([{ label: 'apps/old/package-lock.json', text: JSON.stringify({ lockfileVersion: 1 }) }]),
      /^Error: apps\/old\/package-lock\.json: unsupported lockfileVersion 1/,
    );
  });
});

describe('report', () => {
  const lockfiles = [{ label: 'l' }];
  const stale = [{ name: /^old$/, license: 'MPL-2.0' }];

  it('keeps --json stdout parseable when an exception is unused, sending the note to stderr', () => {
    const { stdout, stderr, exitCode } = report({ lockfiles, violations: [], unusedExceptions: stale }, { json: true });
    assert.deepEqual(JSON.parse(stdout), { violations: [], unusedExceptions: [{ name: '/^old$/', license: 'MPL-2.0' }] });
    assert.match(stderr, /note: exception \/\^old\$\/ \(MPL-2\.0\) matched nothing/);
    assert.equal(exitCode, 0);
  });

  it('keeps --json stdout parseable with violations', () => {
    const violations = [{ lockfile: 'l', name: 'g', version: '1', license: 'GPL-3.0', dev: false }];
    const { stdout, stderr, exitCode } = report({ lockfiles, violations, unusedExceptions: stale }, { json: true });
    assert.deepEqual(JSON.parse(stdout).violations, violations);
    assert.match(stderr, /1 package\(s\) declare a license outside the allowlist/);
    assert.equal(exitCode, 1);
  });

  it('prints notes and the OK line to stdout in text mode', () => {
    const { stdout, stderr, exitCode } = report({ lockfiles, violations: [], unusedExceptions: stale });
    assert.match(stdout, /^note: exception .*\nLicenses OK across 1 lockfiles: l\.\n$/);
    assert.equal(stderr, '');
    assert.equal(exitCode, 0);
  });
});

describe('the repository', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  it('finds a lockfile for every surface', () => {
    const labels = trackedLockfiles(root).map((l) => l.label);
    for (const expected of [
      'apps/becomingone/package-lock.json',
      'apps/goodparts-web/package-lock.json',
      'apps/goodparts/package-lock.json',
      'apps/shanks-awareness/package-lock.json',
      'backend/worker/package-lock.json',
    ]) {
      assert.ok(labels.includes(expected), `missing ${expected}; found ${labels.join(', ')}`);
    }
  });

  it('scopes every exception to lockfiles that exist', () => {
    const labels = new Set(trackedLockfiles(root).map((l) => l.label));
    for (const exception of EXCEPTIONS) {
      for (const lockfile of exception.lockfiles) {
        assert.ok(labels.has(lockfile), `${exception.name} names ${lockfile}, which is not a tracked lockfile`);
      }
    }
  });

  it('has no dependency outside the allowlist and no stale exception', () => {
    const { violations, unusedExceptions } = checkLockfiles(trackedLockfiles(root));
    assert.deepEqual(violations, []);
    assert.deepEqual(
      unusedExceptions.map((e) => String(e.name)),
      [],
    );
  });
});
