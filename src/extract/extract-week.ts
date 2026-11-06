import { ContextSizeExceededError } from '../../modules/foundation-models/src/errors';
import { nicknameCarriesName } from '../episode/names';
import type { RespondRequest, RespondResult } from '../../modules/foundation-models/src/types';
import type { NewPerson } from '../store/roster-store';
import { DETECT_PERSONS_SYSTEM } from './detect-persons-prompt';
import { linkMention, type LinkResult, type RosterPerson, type TieBreak } from './link';
import { foldIntoNewPeople, matchEnrichment, type ProvisionalPerson } from './new-people';
import {
  buildDetectionUser,
  buildEnrichmentUser,
  buildResolutionUser,
  enrichmentInstructions,
  knownSubjectsFor,
  RESOLUTION_INSTRUCTIONS,
  STANDINGS_LINE,
} from './prompt';
import {
  type DetectedMention,
  DETECTION_SCHEMA,
  ENRICHMENT_SCHEMA,
  parseDetection,
  parseEnrichment,
  parseResolution,
  RESOLUTION_SCHEMA,
} from './schema';

/**
 * One week of notes through the on-device pipeline (goodparts-82q): detect people with the
 * Roster's DETECT_PERSONS_SYSTEM, link each mention to the roster by the string rules, ask the model with the
 * roster in the prompt only for what those rules leave open, and describe the people who are
 * new in one more call. Pure over `deps.respond`: no store, no network, nothing leaves the
 * caller's hands. persistWeekExtraction (below) writes the result.
 */

/** Matches GOO-1119's recordings; the fixture replay in fixtures/ was taken at this value. */
export const EXTRACTION_TEMPERATURE = 0.4;
export const DETECTION_MAX_TOKENS = 2048;
export const ENRICHMENT_MAX_TOKENS = 1024;
export const RESOLUTION_MAX_TOKENS = 64;

export type Respond = <T>(request: RespondRequest) => Promise<RespondResult<T>>;

export interface ExtractDeps {
  respond: Respond;
  /** The seed pack's nickname examples (src/seed), for the enrichment instructions. */
  nicknameExamples: readonly string[];
  /** Optional similarity seam for an ambiguous mention; asked before the model is. */
  tieBreak?: TieBreak;
}

export interface ExtractedMention {
  label: string;
  relationship: string;
  context: string;
  valence: number | null;
  link: LinkResult;
  /** For a `new` link: the index into `newPeople` this mention belongs to. */
  newPersonIndex?: number;
}

export interface Usage {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  seconds: number;
}

export interface WeekExtraction {
  mentions: ExtractedMention[];
  newPeople: NewPerson[];
  usage: Usage;
}

const standingsLines = (text: string): string[] => text.split('\n').filter((l) => STANDINGS_LINE.test(l.trim()));

export async function extractWeek(text: string, roster: readonly RosterPerson[], deps: ExtractDeps): Promise<WeekExtraction> {
  const usage: Usage = { calls: 0, inputTokens: 0, outputTokens: 0, seconds: 0 };
  const call = async <T>(request: Omit<RespondRequest, 'target' | 'temperature'>): Promise<T | undefined> => {
    const result = await deps.respond<T>({ target: 'onDevice', temperature: EXTRACTION_TEMPERATURE, ...request });
    usage.calls += 1;
    usage.inputTokens += result.inputTokens;
    usage.outputTokens += result.outputTokens;
    usage.seconds += result.seconds;
    return result.json;
  };

  const detected = parseDetection(
    await call({ instructions: DETECT_PERSONS_SYSTEM, prompt: buildDetectionUser(text), schema: DETECTION_SCHEMA, maximumResponseTokens: DETECTION_MAX_TOKENS }),
  ).filter((m) => m.kind === 'person');

  const knownSubjects = knownSubjectsFor(roster);
  // known_as is not unique; an answer that names two rows stays ambiguous rather than picking one.
  const idsByKnownAs = new Map<string, string[]>();
  for (const p of roster) idsByKnownAs.set(p.knownAs, [...(idsByKnownAs.get(p.knownAs) ?? []), p.id]);
  /**
   * The known names the model gives for one mention. The prompt lists the whole roster, so a big
   * roster can overflow the window when the note does not (goodparts-xa7f): then each half is asked
   * on its own, down to one person. `split` says the roster was split; `complete` is false when
   * some person never fit, so part of the roster went unread.
   */
  type Resolution = { answers: string[]; split: boolean; complete: boolean };
  const resolveOver = async (m: DetectedMention, subjects: readonly string[]): Promise<Resolution> => {
    try {
      const answer = parseResolution(
        await call({ instructions: RESOLUTION_INSTRUCTIONS, prompt: buildResolutionUser(m, subjects), schema: RESOLUTION_SCHEMA, maximumResponseTokens: RESOLUTION_MAX_TOKENS }),
        subjects,
      );
      return { answers: answer === null ? [] : [answer], split: false, complete: true };
    } catch (error) {
      if (!(error instanceof ContextSizeExceededError)) throw error;
      if (subjects.length <= 1) return { answers: [], split: true, complete: false };
      const mid = Math.ceil(subjects.length / 2);
      const a = await resolveOver(m, subjects.slice(0, mid));
      const b = await resolveOver(m, subjects.slice(mid));
      return { answers: [...a.answers, ...b.answers], split: true, complete: a.complete && b.complete };
    }
  };
  const resolveWithRoster = async (m: DetectedMention): Promise<LinkResult> => {
    const byRules = await linkMention(m.name, roster, deps.tieBreak);
    if (byRules.kind === 'linked' || roster.length === 0) return byRules;
    const resolution = await resolveOver(m, knownSubjects);
    const ids = [...new Set(resolution.answers.flatMap((a) => idsByKnownAs.get(a) ?? []))];
    if (resolution.split) {
      // Over parts, an answer is never a pick. Each part saw only some people, and an empty answer
      // can mean "two of these could match" as well as "none", so a name from one part may hide a
      // match in another. Part of the roster unread: the string rules decide, as with no model.
      if (!resolution.complete || ids.length === 0) return byRules.kind === 'ambiguous' ? byRules : { kind: 'new' };
      const rules = byRules.kind === 'ambiguous' ? byRules.candidateIds : [];
      return { kind: 'ambiguous', candidateIds: [...new Set([...ids, ...rules])] };
    }
    if (ids.length === 1) return { kind: 'linked', personId: ids[0] };
    if (ids.length > 1) return { kind: 'ambiguous', candidateIds: ids };
    return byRules.kind === 'ambiguous' ? byRules : { kind: 'new' };
  };

  const mentions: ExtractedMention[] = [];
  // This week's new people, folded among themselves (goodparts-tws): the stored roster cannot see
  // them, so "Mom" and "my mother" on a cold start would otherwise be two people. Each keeps the
  // first mention as its seed, which is the NEW PEOPLE line the enrichment call is asked about.
  let provisional: ProvisionalPerson[] = [];
  const newSeeds: DetectedMention[] = [];
  for (const m of detected) {
    const link = await resolveWithRoster(m);
    const mention: ExtractedMention = { label: m.name, relationship: m.relationship, context: m.context, valence: m.valence, link };
    if (link.kind === 'new') {
      const folded = foldIntoNewPeople(provisional, m.name);
      provisional = folded.people;
      if (folded.index === newSeeds.length) newSeeds.push(m);
      mention.newPersonIndex = folded.index;
    }
    mentions.push(mention);
  }

  let enriched: ReturnType<typeof parseEnrichment> = [];
  if (newSeeds.length > 0) {
    enriched = parseEnrichment(
      await call({ instructions: enrichmentInstructions(deps.nicknameExamples), prompt: buildEnrichmentUser(text, newSeeds), schema: ENRICHMENT_SCHEMA, maximumResponseTokens: ENRICHMENT_MAX_TOKENS }),
      standingsLines(text),
    );
  }
  // Keyed by seed, not by exact label: a model that rewords "Marcus" as "Marcus (nurse)" still
  // describes Marcus (goodparts-tws).
  const answerFor = matchEnrichment(provisional, enriched);

  const newPeople: NewPerson[] = newSeeds.map((seed, i) => {
    const at = answerFor[i];
    const e = at === undefined ? undefined : enriched[at];
    return {
      knownAs: seed.name,
      kind: e?.rosterKind ?? 'other',
      // Checked against this person's own sources (goodparts-a81z): the model may have reworded
      // the label parseEnrichment saw, while the seed name and the writer's labels are what is stored.
      nickname: e?.nicknames.find((n) => !nicknameCarriesName(n, [{ id: 'self', knownAs: seed.name, nickname: null, firstName: e.firstName, aliases: provisional[i].labels }])) ?? null,
      firstName: e?.firstName ?? null,
      traits: e?.traits ?? [],
      // Only labels the writer used, every one this week. A relationship word ("friend") is a
      // classification, not a name for this person; as an alias it would make a later "my friend"
      // an exact match.
      aliases: [...provisional[i].labels],
    };
  });

  return { mentions, newPeople, usage };
}
