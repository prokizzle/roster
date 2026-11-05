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

const hasPossessive = (label: string): boolean => label.split(/\s+/).some((w) => POSSESSIVE.test(w));

/**
 * The names a label calls its person by: its capitalised words, less any possessive owner and any
 * kin title ("Mother-in-law" names no one called Mom).
 */
const ownNames = (label: string): string[] =>
  nameTokens(label.split(/\s+/).filter((w) => !POSSESSIVE.test(w)).join(' ')).filter((t) => !KIN_TOKENS.has(t));

/**
 * The words tokenizing drops that still tell two people apart: initials ("Aunt J", "Dr. K") and
 * the gendered nouns guy and girl ("Gym Guy", "Gym Girl").
 */
const MARKER_NOUNS = new Set(['guy', 'girl']);
const markers = (label: string): string =>
  canonical(label)
    .split(' ')
    .filter((w) => w.length === 1 || MARKER_NOUNS.has(w))
    .sort()
    .join(' ');

/** Whether two labels name the same new person, by the rule above. */
export function sameNewPerson(a: string, b: string): boolean {
  const ta = aliasTokens(a);
  const tb = aliasTokens(b);
  if (ta.length === 0 || tb.length === 0) return false;
  if (markers(a) !== markers(b)) return false;
  // A possessive gives the words an order that matters: "Mom's sister" is not "my sister's mom".
  if (hasPossessive(a) || hasPossessive(b)) return ta.join(' ') === tb.join(' ');
  const sharesName = ownNames(a).some((t) => ownNames(b).includes(t));
  // The same words fold only around a name or a kin title ("Mom" and "my mother"); unnamed
  // descriptors that differ only in dropped words ("the gym guy", "the gym girl") stay apart.
  const anchored = sharesName || ta.some((t) => KIN_TOKENS.has(t));
  if (ta.length === tb.length && contains(ta, tb)) return anchored;
  return sharesName && (contains(ta, tb) || contains(tb, ta));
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
 * (nurse)" for "Marcus"), then, only when the model answered once per seed, the NEW PEOPLE line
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
    hasLabel(s, canonical(label)) || fits(s, label) || s.labels.some((l) => ownNames(l).some((t) => ownNames(label).includes(t)));
  open((s, label) => hasLabel(s, canonical(label)));
  open(fits);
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
