import rawPack from './seed-pack.v1.json';
import { type SeedPack, SeedPackError, validateSeedPack } from './schema';

export * from './real-name';
export * from './schema';

let validated: SeedPack | undefined;

/** The bundled pack, validated once; throws SeedPackError if the asset is malformed. */
export function loadSeedPack(): SeedPack {
  if (validated) return validated;
  const issues = validateSeedPack(rawPack);
  if (issues.length > 0) throw new SeedPackError(issues);
  validated = rawPack as unknown as SeedPack;
  return validated;
}

/** Every human-readable string in the pack, for scanners. */
export function seedPackStrings(pack: SeedPack): string[] {
  return [
    ...pack.nicknames.rules,
    ...pack.nicknames.examples.flatMap((e) => [e.nickname, e.note]),
    ...pack.nicknames.avoid.flatMap((a) => [a.nickname, a.reason]),
    ...pack.episode.tone,
    ...pack.archetypes.flatMap((a) => [a.name, a.description]),
  ];
}
