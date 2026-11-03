import { KNOWN_SUBJECTS_HEADER } from './detect-persons-prompt';

/**
 * The weekly wrap line of a Roster note: the writer's own ranking ("Sunday wrap. Standings this
 * week: ..."). It names people without saying anything about them, so it is removed before either
 * model call: a mention taken from it has no context, and a trait copied from it is a ranking,
 * not a trait (goodparts-82q AC).
 */
export const STANDINGS_LINE = /^(sunday wrap\.|standings\b)/i;

/** The entry without its standings line(s); blank runs the removal leaves are collapsed. */
export function stripStandings(text: string): string {
  return text
    .split('\n')
    .filter((line) => !STANDINGS_LINE.test(line.trim()))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** No IFS parts on The Roster; the worker's prompt still expects the line. */
const NO_PARTS = 'DETECTED PARTS: none detected';

/**
 * The detection user message: the worker's shape (buildDetectUser in
 * backend/worker/src/stages/detect-persons.ts) with no parts, NO known list, and the entry with
 * its standings line removed. The roster is deliberately absent here. GOO-1119 measured the
 * worker prompt alone at 96% recall; re-recording on 2026-11-02 with the roster as KNOWN
 * SUBJECTS returned only the known people (4 of 5, 3 of 5, then 2 of 5 at temperature 0). The
 * roster meets the model in the resolution call instead, for the mentions the string rules in
 * link.ts leave open, where it collapsed every alias in the spike.
 */
export function buildDetectionUser(text: string): string {
  return `${NO_PARTS}\n\nJOURNAL ENTRY:\n"""\n${stripStandings(text)}\n"""`;
}

/**
 * Instructions for the resolution call: one open mention against the roster. The KNOWN SUBJECTS
 * header is the worker's, so the reuse rule the worker tuned (GOO-931) applies unchanged.
 */
export const RESOLUTION_INSTRUCTIONS = [
  'You match one mention from someone\'s private weekly notes against the people they already track.',
  'Answer with the known subject\'s name EXACTLY as listed when the mention clearly means that person:',
  'the same name or a short form of it, or a description that could only be them. When the mention',
  'could be a new person, or could be two of the known ones, answer with an empty string.',
  'Return ONLY valid JSON of this shape: { "knownAs": "string" }',
].join('\n');

/** The resolution user message: the roster, then the mention with the context detection gave it. */
export function buildResolutionUser(mention: { name: string; relationship: string; context: string }, knownSubjects: readonly string[]): string {
  const who = `${mention.name}${mention.relationship ? ` (${mention.relationship})` : ''}`;
  return `${KNOWN_SUBJECTS_HEADER} ${knownSubjects.join(', ')}\n\nMENTION: ${who}\nCONTEXT: ${mention.context}`;
}

/** How each roster person is listed to the model: the label it may return verbatim. */
export function knownSubjectsFor(people: readonly { knownAs: string }[]): string[] {
  return people.map((p) => p.knownAs);
}

/** The roster kinds the enrichment call chooses from (schema.ts holds the enum). */
const ROSTER_KINDS_PROSE =
  '"roster" (someone the writer is dating, seeing or considering), "friend", "family", or "other"';

/**
 * Instructions for the second call, run once per week for the people detection could not link
 * to the roster. `nicknameExamples` are the seed pack's (src/seed), passed in so this module
 * stays free of the JSON import and a recorder script can supply them.
 */
export function enrichmentInstructions(nicknameExamples: readonly string[]): string {
  return [
    'You read one week of someone\'s private dating notes for The Roster, an app that keeps a playful',
    'roster of the people in their dating life. For each person in NEW PEOPLE, using only the entry:',
    `- rosterKind: ${ROSTER_KINDS_PROSE}.`,
    '- firstName: the person\'s first name exactly as the entry writes it, or "" when the entry never gives one. Never invent a name.',
    '- nicknames: two playful nicknames in the style of these examples: ' + nicknameExamples.join(', ') + '.',
    '  Base each on an occupation, a place or a habit from the entry; one to three Title Case words; witty, never cruel; never a real name.',
    '- traits: up to four short traits the entry supports, each at most three words. Describe the person, never the',
    '  writer, and never copy a ranking, standings or "then" sentence; a rank is not a trait.',
    'Return ONLY valid JSON of this shape:',
    '{ "people": [{ "label": "string", "rosterKind": "roster"|"friend"|"family"|"other", "firstName": "string", "nicknames": ["string", "string"], "traits": ["string"] }] }',
  ].join('\n');
}

export interface NewPersonForEnrichment {
  name: string;
  relationship: string;
  context: string;
}

/** The enrichment user message: the unlinked people with the model's own context, then the entry. */
export function buildEnrichmentUser(text: string, people: readonly NewPersonForEnrichment[]): string {
  const list = people
    .map((p) => `- ${p.name}${p.relationship ? ` (${p.relationship})` : ''}: ${p.context}`)
    .join('\n');
  return `NEW PEOPLE:\n${list}\n\nENTRY:\n"""\n${stripStandings(text)}\n"""`;
}
