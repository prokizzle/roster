import { nicknameCarriesName } from '../episode/names';
import { containsTerm, isTitleCaseNickname, loadSeedPack } from '../seed';
import { looksLikeRealName } from '../seed/real-name';

/**
 * JSON schemas for the two on-device calls, in the subset the native SchemaBuilder accepts
 * (modules/foundation-models/README.md): object roots, string enums, numbers, arrays with
 * item bounds. No `minimum`/`maximum` and no nullable types exist in that subset, so the ranges
 * the worker's prompt states (valence -1..1, confidences 0..1) are enforced after parsing, and a
 * missing first name is the empty string on the wire and null in the app.
 */

export const MENTION_KINDS = ['person', 'pet', 'place', 'situation'] as const;
export type MentionKind = (typeof MENTION_KINDS)[number];

export const ROSTER_KINDS = ['roster', 'friend', 'family', 'other'] as const;
export type RosterKind = (typeof ROSTER_KINDS)[number];

export const NICKNAMES_PER_PERSON = 2;
export const MAX_TRAITS = 4;
export const MAX_TRAIT_WORDS = 3;

const str = { type: 'string' } as const;
const num = { type: 'number' } as const;

/** The worker's detection shape (backend/worker/src/stages/detect-persons.ts, DetectedPerson). */
export const DETECTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    persons: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: str,
          kind: { type: 'string', enum: [...MENTION_KINDS] },
          kindConfidence: num,
          relationship: str,
          relationshipConfidence: num,
          valence: { type: 'number', description: 'from -1 (tense) to 1 (warm); 0 when neutral or unknown' },
          context: str,
          triggeredParts: { type: 'array', items: str },
        },
        required: ['name', 'kind', 'kindConfidence', 'relationship', 'relationshipConfidence', 'valence', 'context', 'triggeredParts'],
      },
    },
  },
  required: ['persons'],
} as const;

export const ENRICHMENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    people: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          label: str,
          rosterKind: { type: 'string', enum: [...ROSTER_KINDS] },
          firstName: { type: 'string', description: 'as the entry writes it, or empty when it never gives one' },
          nicknames: { type: 'array', items: str, minItems: NICKNAMES_PER_PERSON, maxItems: NICKNAMES_PER_PERSON },
          traits: { type: 'array', items: str, maxItems: MAX_TRAITS },
        },
        required: ['label', 'rosterKind', 'firstName', 'nicknames', 'traits'],
      },
    },
  },
  required: ['people'],
} as const;

/** The resolution call's answer: a listed KNOWN SUBJECTS name, or empty for none. */
export const RESOLUTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: { knownAs: { type: 'string', description: 'a KNOWN SUBJECTS name exactly as listed, or empty' } },
  required: ['knownAs'],
} as const;

export interface DetectedMention {
  name: string;
  kind: MentionKind;
  kindConfidence: number;
  relationship: string;
  relationshipConfidence: number;
  /** -1..1, or null when the model gave nothing usable. */
  valence: number | null;
  context: string;
}

export interface EnrichedPerson {
  label: string;
  rosterKind: RosterKind;
  firstName: string | null;
  nicknames: string[];
  traits: string[];
}

const clamp = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null;

const asRecords = (payload: unknown, key: string): Record<string, unknown>[] => {
  if (!payload || typeof payload !== 'object') return [];
  const list = (payload as Record<string, unknown>)[key];
  return Array.isArray(list) ? list.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [];
};

const text = (v: unknown): string => String(v ?? '').trim();

/** The detection payload as mentions: ranges clamped, kind allowlisted, nameless rows dropped. */
export function parseDetection(payload: unknown): DetectedMention[] {
  return asRecords(payload, 'persons')
    .map((p) => {
      const kind = text(p.kind).toLowerCase();
      return {
        name: text(p.name),
        kind: (MENTION_KINDS as readonly string[]).includes(kind) ? (kind as MentionKind) : 'person',
        kindConfidence: clamp(p.kindConfidence, 0, 1) ?? 0,
        relationship: text(p.relationship),
        relationshipConfidence: clamp(p.relationshipConfidence, 0, 1) ?? 0,
        valence: clamp(p.valence, -1, 1),
        context: text(p.context),
      };
    })
    .filter((m) => m.name.length > 0);
}

/** The listed name the model chose, or null: anything not in `knownSubjects` verbatim is no answer. */
export function parseResolution(payload: unknown, knownSubjects: readonly string[]): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const answer = text((payload as Record<string, unknown>).knownAs);
  return answer.length > 0 && knownSubjects.includes(answer) ? answer : null;
}

const wordCount = (s: string): number => s.split(/\s+/).filter(Boolean).length;

/** Traits trimmed, deduped case-insensitively, at most three words, never a phrase a standings line holds. */
function cleanTraits(raw: unknown, standings: readonly string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const lowerStandings = standings.map((s) => s.toLowerCase());
  const out: string[] = [];
  for (const item of raw) {
    const t = text(item);
    if (!t || wordCount(t) > MAX_TRAIT_WORDS) continue;
    const lower = t.toLowerCase();
    if (lowerStandings.some((s) => s.includes(lower))) continue;
    if (out.some((o) => o.toLowerCase() === lower)) continue;
    out.push(t);
    if (out.length === MAX_TRAITS) break;
  }
  return out;
}

/** Nicknames that pass the seed pack's bar: Title Case, no forbidden term, not shaped like a real name. */
/** `carriesName` drops a nickname holding the person's own name before the cap counts it. */
function cleanNicknames(raw: unknown, carriesName: (nickname: string) => boolean): string[] {
  if (!Array.isArray(raw)) return [];
  const { forbiddenTerms } = loadSeedPack();
  const out: string[] = [];
  for (const item of raw) {
    const n = text(item);
    if (!n || !isTitleCaseNickname(n) || looksLikeRealName(n) !== null) continue;
    if (forbiddenTerms.some((term) => containsTerm(n, term))) continue;
    if (carriesName(n)) continue;
    if (out.some((o) => o.toLowerCase() === n.toLowerCase())) continue;
    out.push(n);
    if (out.length === NICKNAMES_PER_PERSON) break;
  }
  return out;
}

/**
 * The enrichment payload as people. `standings` are the entry's standings lines (prompt.ts
 * removes them from the model's input; this is the second guard for a trait copied from one).
 */
export function parseEnrichment(payload: unknown, standings: readonly string[]): EnrichedPerson[] {
  return asRecords(payload, 'people')
    .map((p) => {
      const kind = text(p.rosterKind).toLowerCase();
      const firstName = text(p.firstName);
      const self = { id: 'self', knownAs: text(p.label), nickname: null, firstName: firstName || null, aliases: [] };
      return {
        label: text(p.label),
        rosterKind: (ROSTER_KINDS as readonly string[]).includes(kind) ? (kind as RosterKind) : 'other',
        firstName: firstName.length > 0 ? firstName : null,
        // A nickname carrying the first name or a name in the label would let it through every
        // nickname-only surface (goodparts-a81z): "Zorvath's Spotter", "zorvath-fan", "Ann Arbor".
        nicknames: cleanNicknames(p.nicknames, (n) => nicknameCarriesName(n, [self])),
        traits: cleanTraits(p.traits, standings),
      };
    })
    .filter((p) => p.label.length > 0);
}
