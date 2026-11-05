import { aliasTokens, canonical, KIN_TOKENS, nameTokens } from './link';

/**
 * This week's new people before they are stored (goodparts-tws). Linking against the stored
 * roster cannot see them, so two mentions of one new person ("Mom", "my mother") would otherwise
 * become two people on a cold start. Folding here is stricter than linking to the roster: two
 * labels meet only when they carry the same content words (kin folded: "Mom" and "my mother"), or
 * share a name and one label's words contain the other's ("Marcus" and "Marcus the ER nurse").
 * A shared descriptor alone never folds ("Rhea from the gym" is not "Theo from the gym"), nor does
 * a possessive: "Priya's sister" names Priya as the owner, not as the person. A label joins a
 * person only when it fits every label that person already has, so a bare "Sam" cannot bridge
 * "Sam from work" and "Sam from the gym"; and a label that fits two of this week's people starts
 * a third rather than guessing.
 */

export interface ProvisionalPerson {
  /** Every distinct label the writer used this week, first one first. */
  readonly labels: readonly string[];
}

const contains = (outer: readonly string[], inner: readonly string[]): boolean => inner.every((t) => outer.includes(t));

const POSSESSIVE = /(?:['\u2019]s|s['\u2019])$/iu;

const wordsOf = (label: string): string[] => label.split(/[\s,;]+/).filter((w) => w.length > 0);
/** A word without the punctuation around it ("(J)", "K."), its apostrophes kept. */
const bare = (w: string): string => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}'\u2019]+$/gu, '');
/** A word without its possessive ending: "Marcus's" and "Marcus'" are both Marcus. */
const unpossessed = (w: string): string => bare(w).replace(/['\u2019]s$/iu, '').replace(/['\u2019]$/u, '');
const capitalised = (w: string): boolean => /^\p{Lu}/u.test(bare(w));

/**
 * The words that name a possessive owner: each possessive word and the capitalised run before it,
 * so the whole owner goes ("Marcus Reed's sister", "Aunt Rosa's son"), not only its last word.
 */
/** Relation and role words: a capitalised one names a relation, not a person ("Priya's Aunt"). */
const ROLE_WORDS = new Set([
  'aunt', 'auntie', 'uncle', 'cousin', 'niece', 'nephew', 'boss', 'dr', 'doctor', 'coach', 'teacher', 'nurse',
  'friend', 'neighbor', 'neighbour', 'roommate', 'coworker', 'partner', 'wife', 'husband', 'boyfriend', 'girlfriend', 'ex',
]);

const PARTICLES = new Set(['de', 'da', 'di', 'du', 'del', 'della', 'der', 'den', 'van', 'von', 'la', 'le', 'bin', 'ben', 'al', 'el']);
const ownerIndexes = (words: readonly string[]): Set<number> => {
  const out = new Set<number>();
  words.forEach((w, i) => {
    if (!POSSESSIVE.test(bare(w))) return;
    out.add(i);
    // The run takes lowercase surname particles inside a name ("Marcus de Silva's").
    for (let j = i - 1; j >= 0; j--) {
      const particle = PARTICLES.has(bare(words[j]).toLowerCase()) && j > 0 && capitalised(words[j - 1]);
      if (!capitalised(words[j]) && !particle) break;
      out.add(j);
    }
  });
  return out;
};

const hasPossessive = (label: string): boolean => ownerIndexes(wordsOf(label)).size > 0;

/**
 * Who a label's possessives name, kin folded: "J's sister" is owned by j, "my mother's sister" and
 * "Mom's sister" by mom, "my sister" by no one.
 */
const owners = (label: string): string => {
  const words = wordsOf(label);
  const idx = ownerIndexes(words);
  return words
    .filter((_, i) => idx.has(i))
    // A capitalised determiner ("My mother's") is not part of the owner; a one-letter owner is.
    .map((w) => aliasTokens(unpossessed(w))[0] ?? (canonical(unpossessed(w)).length === 1 ? canonical(unpossessed(w)) : ''))
    .filter((t) => t.length > 0)
    .join(' ');
};

/**
 * The names a label calls its person by: its capitalised words, less every possessive owner and
 * any kin title ("Mother-in-law" names no one called Mom).
 */
const ownNames = (label: string): string[] => {
  const words = wordsOf(label);
  const idx = ownerIndexes(words);
  return nameTokens(words.filter((_, i) => !idx.has(i)).join(' ')).filter((t) => !KIN_TOKENS.has(t));
};

/**
 * The words tokenizing drops that still tell two people apart: initials, which are capitalised
 * single letters, through punctuation and possessives ("Aunt J", "Dr. K", "Aunt (J)", "J's
 * sister"; not the article in "Marcus, a nurse" or a label-initial "A"), and the gendered nouns
 * guy and girl ("Gym Guy", "Gym Girl").
 */
const MARKER_NOUNS = new Set(['guy', 'girl']);
const INITIAL = /^\p{Lu}\.?$/u;
const markers = (label: string): string[] => {
  const initials = wordsOf(label)
    .map(unpossessed)
    .filter((w, i) => INITIAL.test(w) && !(i === 0 && /^[AI]$/u.test(wordsOf(label)[0] ?? '')))
    .map((w) => w[0].toLowerCase());
  const nouns = canonical(label).split(' ').filter((w) => MARKER_NOUNS.has(w));
  return [...new Set([...initials, ...nouns])].sort();
};

/**
 * Markers conflict only when both labels carry some and they differ: "Aunt J" is not "Aunt M",
 * but a bare "Aunt" may be "Aunt J", as a bare "Sam" may be "Sam from work".
 */
const markersConflict = (a: string, b: string): boolean => {
  const ma = markers(a);
  const mb = markers(b);
  if (ma.length > 0 && mb.length > 0 && ma.join(' ') !== mb.join(' ')) return true;
  return initialContradicted(a, b) || initialContradicted(b, a);
};

/**
 * An initial is contradicted by a name the other label adds that does not start with it: "Aunt J"
 * is not "Aunt Rosa", but may be "Aunt Jo".
 */
const initialContradicted = (withInitial: string, other: string): boolean => {
  const initials = markers(withInitial).filter((m) => m.length === 1);
  if (initials.length === 0) return false;
  const known = ownNames(withInitial);
  return ownNames(other).some((t) => !known.includes(t) && !initials.includes(t[0]));
};

/** Whether two labels name the same new person, by the rule above. */
export function sameNewPerson(a: string, b: string): boolean {
  const ta = aliasTokens(a);
  const tb = aliasTokens(b);
  if (ta.length === 0 || tb.length === 0) return false;
  if (markersConflict(a, b)) return false;
  const sharesName = ownNames(a).some((t) => ownNames(b).includes(t));
  const nested = contains(ta, tb) || contains(tb, ta);
  // A possessive gives the words an order that matters: "Mom's sister" is not "my sister's mom".
  // Such labels fold on the same words in the same order ("Marcus' sister", "Marcus's sister"),
  // or on a name the person is called by, never the owner's ("Priya's sister Ana" and "Ana").
  // The same words must also have the same owner: "J's sister" is not "my sister". And a role
  // word after a possessive is a relation, not a name: "Priya's Aunt" is not "Aunt".
  if (hasPossessive(a) || hasPossessive(b)) {
    const named = (l: string): string[] => ownNames(l).filter((t) => !ROLE_WORDS.has(t));
    const sharesRealName = named(a).some((t) => named(b).includes(t));
    return (ta.join(' ') === tb.join(' ') && owners(a) === owners(b)) || (sharesRealName && nested);
  }
  // The same words fold only around a name or a kin title ("Mom" and "my mother"); unnamed
  // descriptors that differ only in dropped words ("the gym guy", "the gym girl") stay apart.
  const anchored = sharesName || ta.some((t) => KIN_TOKENS.has(t));
  if (ta.length === tb.length && contains(ta, tb)) return anchored;
  return sharesName && nested;
}

const hasLabel = (p: ProvisionalPerson, key: string): boolean => p.labels.some((l) => canonical(l) === key);
const fits = (p: ProvisionalPerson, label: string): boolean => p.labels.every((l) => sameNewPerson(l, label));

/** Adds one mention's label; returns the new list (the given one is untouched) and its index. */
export function foldIntoNewPeople(
  people: readonly ProvisionalPerson[],
  label: string,
): { people: ProvisionalPerson[]; index: number } {
  const key = canonical(label);
  const exact = key ? people.findIndex((p) => hasLabel(p, key)) : -1;
  if (exact !== -1) return { people: [...people], index: exact };

  const candidates = key ? people.flatMap((p, i) => (fits(p, label) ? [i] : [])) : [];
  if (candidates.length === 1) {
    const index = candidates[0];
    const next = people.map((p, i) => (i === index ? { labels: [...p.labels, label] } : p));
    return { people: next, index };
  }
  return { people: [...people, { labels: [label] }], index: people.length };
}

/**
 * Which enrichment answer belongs to which seed: per seed, the index into `results`, or undefined.
 * First an exact label, then a label that names one seed only by the folding rule ("Marcus
 * (nurse)" for "Marcus"), then one that folds with the seed's first label alone, the NEW PEOPLE
 * line the model was shown ("Sam (coworker)" for a seed also called "Sam the engineer"), then, only when the model answered once per seed, the NEW PEOPLE line
 * order. Each seed takes one answer at most.
 */
export function matchEnrichment(
  seeds: readonly ProvisionalPerson[],
  results: readonly { label: string }[],
): (number | undefined)[] {
  const bySeed: (number | undefined)[] = seeds.map(() => undefined);
  const taken = new Set<number>();
  const assign = (seed: number, result: number): void => {
    bySeed[seed] = result;
    taken.add(result);
  };
  const open = (pick: (seed: ProvisionalPerson, label: string) => boolean): void => {
    results.forEach((r, ri) => {
      if (taken.has(ri)) return;
      // Match against every seed, filled or not: an answer that names two people stays open even
      // when one of them already has an answer.
      const hits = seeds.flatMap((s, si) => (pick(s, r.label) ? [si] : []));
      if (hits.length === 1 && bySeed[hits[0]] === undefined) assign(hits[0], ri);
    });
  };

  // For line order, an answer that shares a name with any of a seed's labels is not anonymous,
  // even when it fails the stricter fold ("Marcus from work" against "Marcus the ER nurse").
  const names = (s: ProvisionalPerson, label: string): boolean =>
    hasLabel(s, canonical(label)) ||
    fits(s, label) ||
    // Owners count here: "Marcus Reed's sister" is not anonymous to a seed called Marcus Reed.
    s.labels.some((l) => nameTokens(l).some((t) => nameTokens(label).includes(t)));
  open((s, label) => hasLabel(s, canonical(label)));
  open(fits);
  // The first-label pass relaxes only the descriptor match: an initial on any alias still rules
  // an answer out ("Sam M" never reaches a seed also called "Sam J").
  open((s, label) => sameNewPerson(s.labels[0], label) && s.labels.every((l) => !markersConflict(l, label)));
  // Line order only places an answer that names no seed at all: "Marcus again" is Marcus's, even
  // when Marcus already has an answer, never the next seed's.
  if (results.length === seeds.length) {
    seeds.forEach((_, i) => {
      const anonymous = !seeds.some((s) => names(s, results[i].label));
      if (bySeed[i] === undefined && !taken.has(i) && anonymous) assign(i, i);
    });
  }
  return bySeed;
}
