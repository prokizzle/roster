/** LicensePlist can exit zero after a write error: check what the binary will contain. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
const ios = path.resolve(process.argv[2]);
const { parse } = createRequire(path.join(ios, '../package.json'))('plist');
const bundle = path.join(ios, 'Settings.bundle');
const readPlist = (name) => parse(readFileSync(path.join(bundle, `${name}.plist`), 'utf8'));
const list = readPlist('com.mono0926.LicensePlist').PreferenceSpecifiers.filter((p) => p.File);
const bodies = new Map(list.map((p) => [p.File, readPlist(p.File).PreferenceSpecifiers.map((s) => s.FooterText ?? '').join('\n').trim()]));
// LicensePlist renders horizontal separators itself and normalizes blank lines.
const normalize = (text) => text?.replace(/^\s*[-=]{3,}\s*$/gm, '').replace(/\s+/g, ' ').trim();
for (const [name, body] of bodies) assert.ok(body.length > 40, `Missing license body: ${name}`);
for (const entry of JSON.parse(readFileSync(path.join(ios, 'license_plist.yml'), 'utf8')).manual) {
  assert.ok(normalize(bodies.get(`com.mono0926.LicensePlist/${entry.name}`)) === normalize(entry.body), `Missing or changed notice: ${entry.name}`);
}
console.log(`Verified ${bodies.size} bundled iOS notices.`);
