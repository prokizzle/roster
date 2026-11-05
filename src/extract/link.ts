import type { RosterKind } from './schema';

/**
 * Deterministic linking of a detected mention to the roster (goodparts-82q). GOO-1119 found that
 * embeddings alone fail to link people across weeks and that the roster in the prompt collapses
 * aliases; this module adds the string rules behind it. Order: an exact match on the known label,
 * an alias, the nickname or the first name; then content-word overlap, most words wins; two
 * people tied is `ambiguous` and goes to the tie-break seam (an embedding similarity later; none
 * is wired today), never to a guess. A mention that carries a name (a capitalised word) links by
 * overlap only to someone who shares that name: "Rhea from the gym" is not Theo from the gym on
 * the strength of "gym", so it stays open for the resolution call. No network, no model call.
 */

export interface RosterPerson {
  id: string;
  /** How the model knows them: the KNOWN SUBJECTS label, e.g. "Marcus the ER nurse". */
  knownAs: string;
  nickname: string | null;
  firstName: string | null;
  kind: RosterKind;
  /** Other labels the writer has used for them. */
  aliases: readonly string[];
}

export type LinkResult =
  | { kind: 'linked'; personId: string }
  | { kind: 'ambiguous'; candidateIds: string[] }
  | { kind: 'new' };

/** Asked only for an ambiguous mention; returns the chosen id or null to leave it ambiguous. */
export type TieBreak = (name: string, candidateIds: string[]) => Promise<string | null>;

const LEADING = /^(the|a|an|my|our)\s+/;

/**
 * Lowercase, diacritics and punctuation removed, leading article or possessive dropped. Letters
 * and digits of every script stay, so 李明 and 王芳 are two keys, not one empty one.
 */
export function canonical(label: string): string {
  const flat = label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.replace(LEADING, '');
}

const STOPWORDS = new Set([
  'the', 'a', 'an', 'my', 'our', 'his', 'her', 'their', 'from', 'on', 'at', 'in', 'of', 'to', 'who', 'that', 'with',
  'and', 'me', 'is', 'guy', 'girl', 'person', 'one', 'new', 'old', 'again', 'still',
]);

/** Kinship words fold onto one token so "my mother" and "Mom" meet. */
const KIN: Record<string, string> = {
  mom: 'mom', mother: 'mom', mum: 'mom', mama: 'mom', ma: 'mom',
  dad: 'dad', father: 'dad', papa: 'dad', pa: 'dad',
  sister: 'sister', sis: 'sister',
  brother: 'brother', bro: 'brother',
  grandma: 'grandma', grandmother: 'grandma', nana: 'grandma',
  grandpa: 'grandpa', grandfather: 'grandpa',
};

/** The folded kin tokens: titles, not names, even when capitalised ("Mother-in-law"). */
export const KIN_TOKENS: ReadonlySet<string> = new Set(Object.values(KIN));

/** A plain plural folds onto its singular ("deadlifts" meets "deadlift"); nothing cleverer. */
const stem = (word: string): string => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);

/**
 * The content words of a label, kinship folded, plurals stemmed, stopwords and one-letter bits
 * gone. A capitalised word is a name and is never stemmed: Lucas is not Luca.
 */
export function aliasTokens(label: string): string[] {
  const out: string[] = [];
  for (const word of label.split(/\s+/)) {
    const named = /^\p{Lu}/u.test(word);
    for (const raw of canonical(word).split(' ')) {
      const t = KIN[raw] ?? (named ? raw : stem(raw));
      if (!t || t.length < 2 || STOPWORDS.has(t) || out.includes(t)) continue;
      out.push(t);
    }
  }
  return out;
}

/** The content tokens of the capitalised words of a label: the names the writer used, as written. */
export function nameTokens(label: string): string[] {
  const out: string[] = [];
  for (const word of label.split(/\s+/)) {
    if (!/^\p{Lu}/u.test(word)) continue;
    for (const t of aliasTokens(word)) if (!out.includes(t)) out.push(t);
  }
  return out;
}

const labelsOf = (p: RosterPerson): string[] =>
  [p.knownAs, p.nickname ?? '', p.firstName ?? '', ...p.aliases].filter((s) => s.length > 0);

const tokensOf = (p: RosterPerson): Set<string> => new Set(labelsOf(p).flatMap(aliasTokens));

/** Pure string rules; see the module note for the order. */
export function resolveMention(name: string, roster: readonly RosterPerson[]): LinkResult {
  const target = canonical(name);
  if (!target) return { kind: 'new' };

  const exact = roster.filter((p) => labelsOf(p).some((l) => canonical(l) === target));
  if (exact.length === 1) return { kind: 'linked', personId: exact[0].id };
  if (exact.length > 1) return { kind: 'ambiguous', candidateIds: exact.map((p) => p.id) };

  const mentionTokens = aliasTokens(name);
  if (mentionTokens.length === 0) return { kind: 'new' };
  const names = nameTokens(name);
  let best = 0;
  let candidates: string[] = [];
  for (const p of roster) {
    const theirs = tokensOf(p);
    const overlap = mentionTokens.filter((t) => theirs.has(t)).length;
    if (overlap === 0) continue;
    // A named mention has to share a name, not only a descriptor.
    if (names.length > 0 && !names.some((t) => theirs.has(t))) continue;
    if (overlap > best) {
      best = overlap;
      candidates = [p.id];
    } else if (overlap === best) {
      candidates.push(p.id);
    }
  }
  if (candidates.length === 1) return { kind: 'linked', personId: candidates[0] };
  if (candidates.length > 1) return { kind: 'ambiguous', candidateIds: candidates };
  return { kind: 'new' };
}

/** resolveMention, then the tie-break seam for an ambiguous result only. */
export async function linkMention(name: string, roster: readonly RosterPerson[], tieBreak?: TieBreak): Promise<LinkResult> {
  const result = resolveMention(name, roster);
  if (result.kind !== 'ambiguous' || !tieBreak) return result;
  const chosen = await tieBreak(name, result.candidateIds);
  return chosen && result.candidateIds.includes(chosen) ? { kind: 'linked', personId: chosen } : result;
}
