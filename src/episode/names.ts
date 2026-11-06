/**
 * The no-first-name rule (goodparts-0pp): an episode may carry nicknames only. Stored first names,
 * and the name-shaped words in how the writer refers to someone ("Theo from the gym", "gym Theo"),
 * are found and replaced before anything is shown or shared, and before a trait reaches the prompt.
 *
 * Matching is script-aware: a name is bounded by anything that is not a letter or digit, so André
 * and 李明 are found, and a Han name is found inside unspaced CJK text. A name of four letters or
 * more is matched in any casing the model might write (theo, Theo, THEO); a shorter one only as
 * stored, so a first name "An" does not eat every "an". A nickname is matched first and kept whole,
 * so "Chase Scene" survives while a person named Chase is still scrubbed. A first name two people
 * share becomes "someone": the writer cannot tell which one the model meant. A nickname that is
 * itself a stored name is not a nickname for this purpose: it is scrubbed, and "someone" stands in.
 * Straight and curly apostrophes are the same letter, and every stored spelling of a name counts.
 */

export interface EpisodePerson {
  id: string;
  knownAs: string;
  nickname: string | null;
  firstName: string | null;
  aliases: readonly string[];
}

export interface NameTerm {
  term: string;
  /** Every spelling the roster holds for this name (`term` first); a short name matches only these. */
  spellings: string[];
  /** Null when two people share the term: it is then scrubbed to "someone", attributed to nobody. */
  personId: string | null;
}

/** The key two spellings of one name share: case-folded, with curly apostrophes made straight. */
const fold = (s: string): string => s.toLowerCase().replace(/’/g, "'");

/** Capitalised with a lowercase letter somewhere (Theo, O'Neil, McKay; not ER), or a word of a script without case (李明). */
const CASED_NAME = /^\p{Lu}[\p{L}'’-]*$/u;
const HAS_LOWER = /\p{Ll}/u;
const HAS_CASE = /\p{LC}/u;
const UNCASED_WORD = /^\p{L}+$/u;
const isNameShaped = (w: string): boolean => (CASED_NAME.test(w) && HAS_LOWER.test(w)) || (UNCASED_WORD.test(w) && !HAS_CASE.test(w));
/** Label words that start capitalised without being a name; applied to labels only, never to a stored first name. */
const LABEL_WORDS = new Set(['the', 'a', 'an', 'my', 'our', 'mom', 'mum', 'dad', 'mother', 'father', 'grandma', 'grandpa']);
const SOMEONE = 'someone';
const HAN = /\p{Script=Han}/u;
const CASE_VARIANTS_FROM = 4;

const words = (text: string): string[] => text.split(/[^\p{L}\p{N}'’-]+/u).filter(Boolean);

export function storedNameTerms(people: readonly EpisodePerson[]): NameTerm[] {
  const byKey = new Map<string, NameTerm>();
  const add = (raw: string, personId: string) => {
    const term = raw.trim();
    const key = fold(term);
    if (!term) return;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { term, spellings: [term], personId });
      return;
    }
    byKey.set(key, {
      ...existing,
      spellings: existing.spellings.includes(term) ? existing.spellings : [...existing.spellings, term],
      personId: existing.personId === personId ? existing.personId : null,
    });
  };
  for (const p of people) {
    if (p.firstName) add(p.firstName, p.id);
    for (const label of [p.knownAs, ...p.aliases]) {
      for (const w of words(label)) if (isNameShaped(w) && !LABEL_WORDS.has(w.toLowerCase())) add(w, p.id);
    }
  }
  return [...byKey.values()];
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]");
const capitalised = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** The spellings a name may take in the answer. */
function spellings(term: string): string[] {
  if (term.length < CASE_VARIANTS_FROM) return [term];
  return [...new Set([term, term.toLowerCase(), capitalised(term), term.toUpperCase()])];
}

/** Only "n't" makes the match a different word: "Don't" is not Don. "Sam's", "Theo'll" and "Theo'd" still name the person. */
const CONTRACTION = `(?!['’]t(?![\\p{L}\\p{N}]))`;
const bounded = (alternatives: string[]): string => `(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])${CONTRACTION}`;

/** Nicknames first and whole, then the names; Han names without boundaries, since CJK text has no spaces. */
function pattern(terms: readonly NameTerm[], nicknames: readonly string[]): RegExp | null {
  if (terms.length === 0) return null;
  const parts: string[] = [];
  const nick = nicknames.filter((n) => n.trim()).map(escapeRegExp);
  if (nick.length > 0) parts.push(bounded(nick));
  const spaced = terms.filter((t) => !HAN.test(t.term)).flatMap((t) => t.spellings.flatMap(spellings)).map(escapeRegExp);
  if (spaced.length > 0) parts.push(bounded(spaced));
  const han = terms.filter((t) => HAN.test(t.term)).flatMap((t) => t.spellings).map(escapeRegExp);
  if (han.length > 0) parts.push(`(?:${han.join('|')})`);
  return new RegExp(parts.join('|'), 'gu');
}

/** The nicknames to keep whole: not one that is a stored name, which is scrubbed like the name it is. */
const nicknamesOf = (people: readonly EpisodePerson[], terms: readonly NameTerm[]): string[] => {
  const names = new Set(terms.map((t) => fold(t.term)));
  return people.flatMap((p) => (p.nickname && !names.has(fold(p.nickname)) ? [p.nickname] : []));
};

/** The stored names present in `text`, as stored (not as written), in order of appearance; nicknames do not count. */
export function findStoredNames(text: string, people: readonly EpisodePerson[]): string[] {
  const terms = storedNameTerms(people);
  const nicknames = nicknamesOf(people, terms);
  const re = pattern(terms, nicknames);
  if (!re) return [];
  const byKey = new Map(terms.map((t) => [fold(t.term), t.term]));
  const protectedSpans = new Set(nicknames.map(fold));
  return [...text.matchAll(re)].map((m) => m[0]).filter((w) => !protectedSpans.has(fold(w))).map((w) => byKey.get(fold(w)) as string);
}

export interface ScrubResult {
  text: string;
  /** Each replaced word as it appeared in the text. */
  replaced: string[];
}

/** `text` with every stored name replaced by that person's nickname, or "someone"; nicknames stay whole. */
export function scrubStoredNames(text: string, people: readonly EpisodePerson[]): ScrubResult {
  const terms = storedNameTerms(people);
  const nicknames = nicknamesOf(people, terms);
  const re = pattern(terms, nicknames);
  if (!re) return { text, replaced: [] };
  const protectedSpans = new Set(nicknames.map(fold));
  const nicknameOf = new Map(people.map((p) => [p.id, p.nickname && protectedSpans.has(fold(p.nickname)) ? p.nickname : SOMEONE]));
  const personOf = new Map(terms.map((t) => [fold(t.term), t.personId]));
  const replaced: string[] = [];
  const out = text.replace(re, (word) => {
    if (protectedSpans.has(fold(word))) return word;
    replaced.push(word);
    const personId = personOf.get(fold(word));
    return personId ? (nicknameOf.get(personId) ?? SOMEONE) : SOMEONE;
  });
  return { text: out, replaced };
}
