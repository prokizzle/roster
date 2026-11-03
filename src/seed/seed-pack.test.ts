import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { loadSeedPack, seedPackStrings } from './index';
import { looksLikeRealName } from './real-name';

const pack = loadSeedPack();

describe('the shipped seed pack', () => {
  it('is version 1 with twelve nickname examples and ten archetypes', () => {
    expect(pack.version).toBe(1);
    expect(pack.nicknames.examples).toHaveLength(12);
    expect(pack.archetypes).toHaveLength(10);
  });

  it('has no nickname, in the examples or the avoid list, shaped like a real name, except the avoid entry that shows one', () => {
    for (const example of pack.nicknames.examples) expect(looksLikeRealName(example.nickname), example.nickname).toBeNull();
    const named = pack.nicknames.avoid.filter((entry) => looksLikeRealName(entry.nickname) !== null);
    expect(named.map((entry) => entry.reason)).toEqual(['A first name.']);
  });

  it('has no term from the repository name denylist in any string', () => {
    // The GOO-943 scanner, hashed entries only; the pack file is also scanned by CI, this pins the
    // rule to the data rather than to the file.
    const scannerPath = resolve(process.cwd(), '..', '..', 'scripts', 'check-name-denylist.mjs');
    // Node's own require (22.12+ loads ESM), not vitest's resolver, which stays inside apps/roster.
    const scanner = createRequire(import.meta.url)(scannerPath) as {
      loadList(): Map<string, string>;
      scanText(text: string, entries: Map<string, string>): { line: number; label: string }[];
    };
    const hits = scanner.scanText(seedPackStrings(pack).join('\n'), scanner.loadList());
    expect(hits).toEqual([]);
  });

  it('is the JSON file byte-for-byte, so the module cannot drift from the asset', () => {
    const raw = JSON.parse(readFileSync(resolve(process.cwd(), 'src/seed/seed-pack.v1.json'), 'utf8'));
    expect(pack).toEqual(raw);
  });
});
