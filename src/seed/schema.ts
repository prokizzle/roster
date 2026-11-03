/**
 * The Roster's seed pack (goodparts-ahy): nickname style examples, episode tone and archetype
 * references, bundled in the app as versioned JSON. The content is copy Nick approves; this file
 * is the shape it must keep. No validation library: the pack is small and the rules are specific.
 */

export const SEED_PACK_VERSION = 1;

export type NicknameBasis = 'occupation' | 'place' | 'habit';
export const NICKNAME_BASES: readonly NicknameBasis[] = ['occupation', 'place', 'habit'];

/** One to three words, each starting with a capital letter (digits allowed inside). */
export const NICKNAME_MAX_WORDS = 3;
const NICKNAME_WORD = /^[A-Z][A-Za-z0-9']*$/;
const ARCHETYPE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ILLUSTRATION_PREFIX = 'archetype-';

export interface NicknameExample {
  readonly nickname: string;
  readonly basis: NicknameBasis;
  readonly note: string;
}

export interface NicknameToAvoid {
  readonly nickname: string;
  readonly reason: string;
}

export interface Archetype {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Asset reference, `archetype-<id>`; the illustrations are reusable drawings, never a photo. */
  readonly illustration: string;
}

export interface SeedPack {
  readonly version: typeof SEED_PACK_VERSION;
  readonly nicknames: {
    readonly rules: readonly string[];
    readonly examples: readonly NicknameExample[];
    readonly avoid: readonly NicknameToAvoid[];
  };
  readonly episode: { readonly tone: readonly string[] };
  readonly archetypes: readonly Archetype[];
  /** Words no string in the pack may contain, whole-word and case-insensitive. */
  readonly forbiddenTerms: readonly string[];
}

export interface SeedPackIssue {
  readonly path: string;
  readonly message: string;
}

export class SeedPackError extends Error {
  constructor(readonly issues: readonly SeedPackIssue[]) {
    super(`seed pack invalid: ${issues.map((i) => `${i.path} ${i.message}`).join('; ')}`);
    this.name = 'SeedPackError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Whether `text` contains `term` as a whole word or phrase, ignoring case. */
export function containsTerm(text: string, term: string): boolean {
  const escaped = term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z0-9])${escaped}($|[^A-Za-z0-9])`, 'i').test(text);
}

export function isTitleCaseNickname(nickname: string): boolean {
  const words = nickname.trim().split(/\s+/);
  if (nickname.trim() === '' || words.length > NICKNAME_MAX_WORDS) return false;
  return words.every((word) => NICKNAME_WORD.test(word));
}

/** Every issue in the pack, in document order; an empty array means valid. */
export function validateSeedPack(value: unknown): SeedPackIssue[] {
  const issues: SeedPackIssue[] = [];
  const issue = (path: string, message: string): void => {
    issues.push({ path, message });
  };
  if (!isRecord(value)) return [{ path: '$', message: 'must be an object' }];

  if (value.version !== SEED_PACK_VERSION) issue('$.version', `must be ${SEED_PACK_VERSION}`);

  const forbidden = Array.isArray(value.forbiddenTerms) ? value.forbiddenTerms.filter(nonEmptyString) : [];
  if (!Array.isArray(value.forbiddenTerms) || forbidden.length === 0 || forbidden.length !== value.forbiddenTerms.length) {
    issue('$.forbiddenTerms', 'must be a non-empty list of terms');
  }
  const checkCopy = (path: string, text: unknown): void => {
    if (!nonEmptyString(text)) {
      issue(path, 'must be a non-empty string');
      return;
    }
    for (const term of forbidden) if (containsTerm(text, term)) issue(path, `contains the forbidden term "${term}"`);
  };
  const checkStringList = (path: string, list: unknown): void => {
    if (!Array.isArray(list) || list.length === 0) {
      issue(path, 'must be a non-empty list');
      return;
    }
    for (const [i, text] of list.entries()) checkCopy(`${path}[${i}]`, text);
  };

  const nicknames = isRecord(value.nicknames) ? value.nicknames : {};
  if (!isRecord(value.nicknames)) issue('$.nicknames', 'must be an object');
  checkStringList('$.nicknames.rules', nicknames.rules);
  if (!Array.isArray(nicknames.examples) || nicknames.examples.length === 0) {
    issue('$.nicknames.examples', 'must be a non-empty list');
  } else {
    const seen = new Set<string>();
    for (const [i, example] of nicknames.examples.entries()) {
      const path = `$.nicknames.examples[${i}]`;
      if (!isRecord(example)) {
        issue(path, 'must be an object');
        continue;
      }
      if (!nonEmptyString(example.nickname) || !isTitleCaseNickname(example.nickname)) {
        issue(`${path}.nickname`, `must be one to ${NICKNAME_MAX_WORDS} Title Case words`);
      } else {
        checkCopy(`${path}.nickname`, example.nickname);
        const key = example.nickname.toLowerCase();
        if (seen.has(key)) issue(`${path}.nickname`, 'duplicates an earlier example');
        seen.add(key);
      }
      if (!NICKNAME_BASES.includes(example.basis as NicknameBasis)) issue(`${path}.basis`, `must be one of ${NICKNAME_BASES.join(', ')}`);
      checkCopy(`${path}.note`, example.note);
    }
  }
  if (!Array.isArray(nicknames.avoid)) {
    issue('$.nicknames.avoid', 'must be a list');
  } else {
    for (const [i, entry] of nicknames.avoid.entries()) {
      const path = `$.nicknames.avoid[${i}]`;
      if (!isRecord(entry)) {
        issue(path, 'must be an object');
        continue;
      }
      if (!nonEmptyString(entry.nickname)) issue(`${path}.nickname`, 'must be a non-empty string');
      checkCopy(`${path}.reason`, entry.reason);
    }
  }

  const episode = isRecord(value.episode) ? value.episode : {};
  if (!isRecord(value.episode)) issue('$.episode', 'must be an object');
  checkStringList('$.episode.tone', episode.tone);

  if (!Array.isArray(value.archetypes) || value.archetypes.length === 0) {
    issue('$.archetypes', 'must be a non-empty list');
  } else {
    const ids = new Set<string>();
    for (const [i, archetype] of value.archetypes.entries()) {
      const path = `$.archetypes[${i}]`;
      if (!isRecord(archetype)) {
        issue(path, 'must be an object');
        continue;
      }
      const id = typeof archetype.id === 'string' ? archetype.id : '';
      if (!ARCHETYPE_ID.test(id)) issue(`${path}.id`, 'must be kebab-case');
      else if (ids.has(id)) issue(`${path}.id`, 'duplicates an earlier archetype');
      ids.add(id);
      checkCopy(`${path}.name`, archetype.name);
      checkCopy(`${path}.description`, archetype.description);
      if (archetype.illustration !== `${ILLUSTRATION_PREFIX}${id}`) issue(`${path}.illustration`, `must be ${ILLUSTRATION_PREFIX}<id>`);
    }
  }
  return issues;
}
