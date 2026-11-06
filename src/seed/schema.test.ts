import { describe, expect, it } from 'vitest';
import pack from './seed-pack.v1.json';
import { SEED_PACK_VERSION, validateSeedPack } from './schema';

// biome-ignore lint/suspicious/noExplicitAny: the mutators bend the pack into invalid shapes on purpose.
type LoosePack = Record<string, any>;
type Mutator = (p: LoosePack) => void;
function broken(mutate: Mutator): string[] {
  const copy = structuredClone(pack) as LoosePack;
  mutate(copy);
  return validateSeedPack(copy).map((issue) => issue.path);
}

describe('validateSeedPack', () => {
  it('accepts the shipped pack', () => {
    expect(validateSeedPack(pack)).toEqual([]);
    expect(pack.version).toBe(SEED_PACK_VERSION);
  });

  it('rejects a non-object and a wrong version', () => {
    expect(validateSeedPack(null).map((i) => i.path)).toEqual(['$']);
    expect(broken((p) => { p.version = 2; })).toContain('$.version');
    expect(broken((p) => { delete p.version; })).toContain('$.version');
  });

  it('requires at least one example, one tone note, one archetype', () => {
    expect(broken((p) => { p.nicknames.examples = []; })).toContain('$.nicknames.examples');
    expect(broken((p) => { p.episode.tone = []; })).toContain('$.episode.tone');
    expect(broken((p) => { p.archetypes = []; })).toContain('$.archetypes');
  });

  it('holds nickname examples to one to three Title Case words and a known basis', () => {
    expect(broken((p) => { p.nicknames.examples[0].nickname = 'the nurse'; })).toContain('$.nicknames.examples[0].nickname');
    expect(broken((p) => { p.nicknames.examples[0].nickname = 'The Guy From The Gym'; })).toContain('$.nicknames.examples[0].nickname');
    expect(broken((p) => { p.nicknames.examples[0].nickname = ''; })).toContain('$.nicknames.examples[0].nickname');
    expect(broken((p) => { p.nicknames.examples[0].basis = 'vibe'; })).toContain('$.nicknames.examples[0].basis');
    expect(broken((p) => { p.nicknames.examples[0].note = ''; })).toContain('$.nicknames.examples[0].note');
  });

  it('rejects duplicate nicknames and duplicate archetype ids', () => {
    expect(broken((p) => { p.nicknames.examples[1].nickname = p.nicknames.examples[0].nickname; })).toContain('$.nicknames.examples[1].nickname');
    expect(broken((p) => { p.archetypes[1].id = p.archetypes[0].id; })).toContain('$.archetypes[1].id');
  });

  it('requires kebab-case archetype ids and an illustration reference built from the id', () => {
    expect(broken((p) => { p.archetypes[0].id = 'Front Runner'; })).toContain('$.archetypes[0].id');
    expect(broken((p) => { p.archetypes[0].illustration = 'hero.png'; })).toContain('$.archetypes[0].illustration');
  });

  it('rejects a forbidden term anywhere in the copy, case-insensitively, as a whole word', () => {
    expect(broken((p) => { p.episode.tone.push('Watch for Red Flags.'); })).toContain(`$.episode.tone[${pack.episode.tone.length}]`);
    expect(broken((p) => { p.archetypes[0].description = 'He got the rose.'; })).toContain('$.archetypes[0].description');
    expect(broken((p) => { p.nicknames.examples[0].note = 'Rosemary is a herb.'; })).toEqual([]);
    expect(broken((p) => { p.forbiddenTerms = []; })).toContain('$.forbiddenTerms');
  });
});
