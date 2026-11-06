/**
 * The hard limits of The Roster's voice (goodparts-9yfm, decision 010), as a check every bundled
 * string and every seed-pack tone line must pass. The voice is a drama-queen best friend: shady,
 * never cruel. Apple's on-device guardrails refuse what these limits refuse, App Review 1.1
 * rejects it, and the share text lands in real group chats.
 */

/** Profanity roots matched anywhere inside a word, so compounds and every inflection count. */
const PROFANITY_ROOTS = ['fuck', 'shit', 'bitch', 'cunt', 'whore', 'slut', 'bastard', 'asshole', 'motherf'];

/** Profanity matched as a whole word, with its inflections, because the letters also start ordinary words. */
const PROFANITY_WORDS = ['ass', 'crap', 'piss', 'dick', 'cock'];

/** Words that only land as a joke about someone's body, looks, age or health. */
const BODY_AND_HEALTH = ['fat', 'ugly', 'bald', 'crazy', 'insane', 'psycho', 'retard', 'retarded', 'cripple'];

/** Explicitness the voice stays out of. */
const EXPLICIT = ['sex', 'sexy', 'naked', 'nude', 'horny', 'hookup', 'hook up', 'hooked up', 'slept with', 'in bed'];

export type VoiceIssueKind = 'profanity' | 'body-or-health' | 'explicit';

export interface VoiceIssue {
  readonly kind: VoiceIssueKind;
  readonly term: string;
}

const escapeRegExp = (term: string): string => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The term and, for a word ending in y, its stem before -ier/-iest: ugly, ugli(er). */
const stems = (term: string): string => [term, ...(term.endsWith('y') ? [term.slice(0, -1)] : [])].map(escapeRegExp).join('|');
/** Whole word, allowing a doubled final consonant and the common inflections, comparatives and superlatives: "crapping", "shitty", "asses", "fattest", "uglier". */
const wholeWord = (term: string): RegExp =>
  new RegExp(`(^|[^a-z0-9])(${stems(term)})(${escapeRegExp(term.slice(-1))})?(s|es|ed|ing|y|ty|er|ers|est|ier|iest|ness)?($|[^a-z0-9])`, 'i');
const anywhere = (term: string): RegExp => new RegExp(escapeRegExp(term), 'i');

const check = (kind: VoiceIssueKind, terms: readonly string[], text: string, pattern: (term: string) => RegExp): VoiceIssue[] =>
  terms.filter((term) => pattern(term).test(text)).map((term) => ({ kind, term }));

/** Every hard-limit violation in `text`; an empty list means the string may ship. */
export function voiceIssues(text: string): VoiceIssue[] {
  return [
    ...check('profanity', PROFANITY_ROOTS, text, anywhere),
    ...check('profanity', PROFANITY_WORDS, text, wholeWord),
    ...check('body-or-health', BODY_AND_HEALTH, text, wholeWord),
    ...check('explicit', EXPLICIT, text, wholeWord),
  ];
}

/** Every string inside a copy bundle, however nested, with functions skipped (callers test those with sample arguments). */
export function stringsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value && typeof value === 'object') return Object.values(value).flatMap(stringsIn);
  return [];
}
