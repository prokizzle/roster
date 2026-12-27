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
