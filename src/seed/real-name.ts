/**
 * Shape rules for a nickname that is probably a real name (goodparts-ahy). They run on the phone
 * over generator output and in tests over the seed pack. The hashed repository denylist (GOO-943)
 * is the other half and runs in CI and in seed-pack.test.ts; it cannot ship in the app.
 */

export type RealNameReason =
  | 'name-before-preposition'
  | 'name-before-the'
  | 'possessive-name'
  | 'honorific'
  | 'initial';

const HONORIFICS = /^(dr|mr|mrs|ms|mx|miss|sir|prof|coach)\.?$/i;
const PREPOSITIONS = /^(from|at|in|who|with|of|near)$/i;
const CAPITALISED = /^[A-Z][a-z]+$/;
const INITIAL = /^[A-Z]\.?$/;
/** Common label words a nickname may open with; a capitalised word that is one of these is not a name. */
const LABEL_WORDS = new Set(['the', 'a', 'an', 'my', 'our', 'mister', 'captain', 'coach']);

/**
 * The reason `nickname` looks like a real name, or null when it does not. The rules need context
 * around the name (a preposition, "the", a possessive, an honorific, an initial): a bare one-word
 * nickname cannot be told from a noun without a name list, which the app does not carry. That case
 * is the generator prompt's job (pack rule 3) and the repository denylist's in CI.
 */
export function looksLikeRealName(nickname: string): RealNameReason | null {
  const words = nickname.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const [first, second] = words;
  const firstIsLabel = LABEL_WORDS.has(first.toLowerCase());
  if (HONORIFICS.test(first) && second !== undefined && CAPITALISED.test(second)) return 'honorific';
  if (INITIAL.test(first) && second !== undefined) return 'initial';
  if (/^[A-Z][a-z]+'s$/.test(first)) return 'possessive-name';
  if (CAPITALISED.test(first) && !firstIsLabel && second !== undefined) {
    if (PREPOSITIONS.test(second)) return 'name-before-preposition';
    if (second.toLowerCase() === 'the') return 'name-before-the';
  }
  return null;
}
