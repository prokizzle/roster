/**
 * The no-first-name rule (goodparts-0pp): an episode may carry nicknames only. Stored first names,
 * and the name-shaped words in how the writer refers to someone ("Theo from the gym", "gym Theo"),
 * are found and replaced before anything is shown or shared, and before a trait reaches the prompt.
 *
 * Matching is script-aware: a name is bounded by anything that is not a letter or digit, so André
 * and 李明 are found, and a Han name is found inside unspaced CJK text. A name of four letters or
 * more is matched in any casing the model might write (theo, Theo, THEO); a shorter one only as
 * stored, so a first name "An" does not eat every "an". A nickname is matched first and kept whole.
 * A first name two people share becomes "someone": the writer cannot tell which one the model
 * meant. A nickname that carries a stored name, anyone's (whole, possessive, hyphenated, or one word
 * of a multi-word first name; "Chase Scene" when someone is named Chase), is not a nickname for
 * this purpose: it is never shown, the name in it is scrubbed, and "someone" stands in for the
 * person (goodparts-a81z).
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
/** The words of a multi-word or hyphenated first name, each a name on its own, in whatever casing it was stored. */
const nameParts = (firstName: string): string[] => firstName.split(/[^\p{L}\p{N}'’]+/u).filter((w) => w.length > 0);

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
    if (p.firstName) {
      add(p.firstName, p.id);
      // "Quelby Ann" and "Mary-Jo": each part names the person on its own.
      const parts = nameParts(p.firstName);
      if (parts.length > 1) for (const part of parts) add(part, p.id);
    }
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

/** `s` matched in any casing, letter by letter: no regex flag, so the names around it keep their own casing rule. */
const caseless = (s: string): string =>
  [...s]
    .map((c) => {
      if (c === "'" || c === '’') return "['’]";
      const lo = c.toLowerCase();
      const up = c.toUpperCase();
      return lo !== up && lo.length === 1 && up.length === 1 ? `[${lo}${up}]` : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');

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

/**
 * The nickname-only matcher: the scrub's terms and boundaries, case-insensitive for every name. A
 * nickname is short and chosen, so "bo knows" carries a stored "Bo"; the scrub keeps its own
 * casing rule for prose, where "an" is not "An".
 */
const nicknameMatcher = (terms: readonly NameTerm[]): RegExp | null => {
  const re = pattern(terms, []);
  return re ? new RegExp(re.source, 'giu') : null;
};

function carriesName(nickname: string, re: RegExp | null): boolean {
  if (!re) return false;
  re.lastIndex = 0;
  return re.test(nickname);
}

/**
 * True when the nickname holds a stored name anywhere in it: whole, possessive ("Zorvath's Fan"),
 * hyphenated ("zorvath-fan"), in any casing, or one word of a multi-word first name. The same
 * terms and boundaries as the scrub, with no nickname protected. Such a nickname is never shown.
 */
export function nicknameCarriesName(nickname: string, people: readonly EpisodePerson[]): boolean {
  return carriesName(nickname, nicknameMatcher(storedNameTerms(people)));
}

/** The nickname a surface may show for `person`: null when there is none or it carries a stored name. */
export function shownNickname(person: Pick<EpisodePerson, 'nickname'>, people: readonly EpisodePerson[]): string | null {
  return person.nickname && !nicknameCarriesName(person.nickname, people) ? person.nickname : null;
}

interface ScrubTerms {
  terms: NameTerm[];
  /** The nicknames to keep whole: none that carries a stored name. */
  nicknames: string[];
  /** The nicknames that carry a stored name: matched whole in any casing, the names in them scrubbed. */
  carrying: string[];
  /** Every stored name in any casing, for the names inside a carrying nickname. */
  inner: RegExp | null;
}

function scrubTerms(people: readonly EpisodePerson[]): ScrubTerms {
  const terms = storedNameTerms(people);
  const inner = nicknameMatcher(terms);
  const nicknames: string[] = [];
  const carrying: string[] = [];
  for (const p of people) {
    if (p.nickname) (carriesName(p.nickname, inner) ? carrying : nicknames).push(p.nickname);
  }
  return { terms, nicknames, carrying, inner };
}

/** One stored name found in a text: [start, end) and the name as written there. */
interface NameRange {
  start: number;
  end: number;
  word: string;
}

/**
 * Every stored name in `text`, found against the original text in one go (goodparts-2kd7):
 * - the main pass: names outside the clean nicknames, which it keeps whole;
 * - each carrying nickname on its own, in any casing, so overlapping occurrences ("Chalk Bag Bo"
 *   and "Bag Bo An") are all seen, with the names inside them in any casing.
 * Overlapping ranges merge, the earlier and longer one kept: "bo li" (a full first name) is one
 * name even when a carrying "Li Knows" holds its second part.
 */
function nameRanges(text: string, terms: ScrubTerms): NameRange[] {
  const { nicknames, carrying, inner } = terms;
  const re = pattern(terms.terms, nicknames);
  const protectedSpans = new Set(nicknames.map(fold));
  const found: NameRange[] = [];
  if (re) {
    for (const m of text.matchAll(re)) if (!protectedSpans.has(fold(m[0]))) found.push({ start: m.index, end: m.index + m[0].length, word: m[0] });
  }
  if (inner) {
    for (const nickname of carrying.filter((n) => n.trim())) {
      // A zero-width lookahead with a capture: every start is tried, so occurrences that overlap
      // each other ("bo bo bo" for "Bo Bo") are all collected.
      for (const m of text.matchAll(new RegExp(`(?=(${bounded([caseless(nickname)])}))`, 'gu'))) {
        const span = m[1] as string;
        for (const n of namesWithin(span, inner)) found.push({ start: m.index + n.at, end: m.index + n.at + n.word.length, word: n.word });
      }
    }
  }
  const sorted = [...found].sort((a, b) => a.start - b.start || b.end - a.end);
  // Local accumulation only: each merged range is a new object; the input ranges are not changed.
  const kept: NameRange[] = [];
  for (const r of sorted) {
    const last = kept[kept.length - 1];
    if (!last || r.start >= last.end) kept.push(r);
    else if (r.end > last.end) kept[kept.length - 1] = { ...last, end: r.end };
  }
  return kept;
}

/** True when `text` shows `nickname` as words of its own, in any casing: "Bo" is not in "Nobody". */
export function showsNickname(text: string, nickname: string): boolean {
  if (!nickname.trim()) return false;
  return new RegExp(bounded([caseless(nickname)]), 'u').test(text);
}

/** The names inside one carrying-nickname occurrence, as written there, with their offsets in it. */
function namesWithin(span: string, inner: RegExp): { at: number; word: string }[] {
  inner.lastIndex = 0;
  return [...span.matchAll(inner)].map((m) => ({ at: m.index, word: m[0] }));
}

/** The stored names present in `text`, as stored (not as written), in order of appearance; nicknames do not count. */
export function findStoredNames(text: string, people: readonly EpisodePerson[]): string[] {
  const terms = scrubTerms(people);
  const byKey = new Map(terms.terms.map((t) => [fold(t.term), t.term]));
  return nameRanges(text, terms).map((r) => byKey.get(fold(r.word)) ?? r.word);
}

export interface ScrubResult {
  text: string;
  /** Each replaced word as it appeared in the text. */
  replaced: string[];
}

/** `text` with every stored name replaced by that person's nickname, or "someone"; nicknames stay whole. */
export function scrubStoredNames(text: string, people: readonly EpisodePerson[]): ScrubResult {
  const terms = scrubTerms(people);
  const protectedSpans = new Set(terms.nicknames.map(fold));
  const nicknameOf = new Map(people.map((p) => [p.id, p.nickname && protectedSpans.has(fold(p.nickname)) ? p.nickname : SOMEONE]));
  const personOf = new Map(terms.terms.map((t) => [fold(t.term), t.personId]));
  const ranges = nameRanges(text, terms);
  const replacementFor = (word: string): string => {
    const personId = personOf.get(fold(word));
    return personId ? (nicknameOf.get(personId) ?? SOMEONE) : SOMEONE;
  };
  // Built left to right from the original text, so no replacement is read again as a name.
  let out = '';
  let at = 0;
  for (const r of ranges) {
    out += text.slice(at, r.start) + replacementFor(text.slice(r.start, r.end));
    at = r.end;
  }
  return { text: out + text.slice(at), replaced: ranges.map((r) => text.slice(r.start, r.end)) };
}
