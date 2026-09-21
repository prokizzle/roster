import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nativeEntries, assertBundleCoverage } from './mobile-notices.mjs';

test('native entries preserve full grant, Apache NOTICE and separately attributed vendored code', () => {
  const data = { texts: { a: 'Copyright Alice\nMIT grant', b: 'Copyright Bob\nBSD grant' }, packages: [
    { name: '@a/b', version: '1', license: 'MIT', text: 'a', notice: 'Apache NOTICE', vendored: [{ path: 'vendor/LICENSE', text: 'b' }] },
  ] };
  const [entry] = nativeEntries(data);
  assert.equal(entry.name, '@a/b');
  assert.equal(entry.version, '1');
  assert.equal(entry.body, 'Copyright Alice\nMIT grant\n\nNOTICE\nApache NOTICE\n\nvendor/LICENSE\nCopyright Bob\nBSD grant');
  assert.throws(() => nativeEntries({ ...data, texts: {} }), /Missing license text/);
  assert.throws(() => nativeEntries({ ...data, packages: [{ ...data.packages[0], text: null }] }), /Missing license text/);
});

test('release source maps catch an omitted or wrongly excluded mobile dependency', () => {
  const entries = [{ name: '@a/b' }];
  assertBundleCoverage(['../node_modules/@a/b/index.js', 'src/app.ts'], entries, new Set());
  assertBundleCoverage(['../node_modules/local/index.js'], [], new Set(['local']));
  assert.throws(() => assertBundleCoverage(['node_modules/omitted/index.js'], entries, new Set()), /omitted/);
  assert.throws(() => assertBundleCoverage(['C:\\app\\node_modules\\web-only\\index.js'], entries, new Set()), /web-only/);
});

// This runs before installs in CI: source captures must remain self-contained.
test('supplemental captures have readable text and font attribution', async () => {
  const { readFileSync } = await import('node:fs');
  const data = JSON.parse(readFileSync(new URL('./mobile-license-sources.json', import.meta.url)));
  for (const capture of Object.values(data.packages)) {
    assert.ok(data.texts[capture.text]?.length > 100, capture.url);
    assert.ok(capture.url.startsWith('https://'));
  }
  for (const font of Object.values(data.fonts)) {
    assert.match(font.text, /SIL OPEN FONT LICENSE/);
    assert.match(font.text, /Copyright/);
    assert.ok(Object.keys(font.files).length);
  }
  for (const license of Object.values(data.androidLicenses)) assert.ok(license.content.length > 100, license.name);
});
