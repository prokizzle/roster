import { ContentBlockedError } from '../../modules/foundation-models/src/errors';
import type { ModelTarget, RespondResult } from '../../modules/foundation-models/src/types';
import type { SeedPack } from '../seed';
import { type EpisodePerson, scrubStoredNames } from './names';
import { choosePath, type EpisodeProgress, type PathProbes, type Respond, writeWithFallback } from './path';
import { EPISODE_MAX_TOKENS, EPISODE_SCHEMA, type EpisodeText, episodeInstructions, episodeUser, parseEpisode, renderEpisode } from './prompt';
import type { CastEntry, EpisodeInput } from './standings';
import { templateEpisode } from './template';

/** The on-device model wrote a creative recap at this temperature in GOO-1119 without inventing names. */
export const EPISODE_TEMPERATURE = 0.7;

export interface WriteEpisodeDeps extends PathProbes {
  pack: SeedPack;
  respond: Respond;
  onProgress?(progress: EpisodeProgress): void;
  pccDeadlineMs?: number;
}

export interface WrittenEpisode {
  title: string;
  /** The share text: title, body, standings. */
  text: string;
  path: ModelTarget;
  fellBack: string | null;
  /** Set when the model refused the week and the text is the template recap (decision 010). */
  refused: 'guardrailViolation' | 'refusal' | null;
  /** Stored names the model wrote and the scrub replaced, as written. Empty on a clean answer. */
  scrubbed: string[];
  usage: { inputTokens: number; outputTokens: number; seconds: number };
}

export class EpisodeAnswerError extends Error {
  constructor() {
    super('the model did not return an episode with a title and a body');
    this.name = 'EpisodeAnswerError';
  }
}

const PCC_ANSWER_FELL_BACK = 'the PCC answer was not an episode';
const NO_USAGE = { inputTokens: 0, outputTokens: 0, seconds: 0 };

/**
 * The template recap for a week the model refused (decision 010): a guardrail refusal is a
 * known outcome, never an error on screen. Written from the standings, so it carries no stored
 * name to scrub.
 */
/**
 * The template recap after a refusal, scrubbed like a written answer: a nickname can equal another
 * person's stored first name, and `scrubStoredNames` is what resolves that collision.
 */
function refusedEpisode(input: EpisodeInput, people: readonly EpisodePerson[], error: ContentBlockedError, fellBack: string | null): WrittenEpisode {
  const draft = templateEpisode(input);
  const title = scrubStoredNames(draft.title, people);
  const body = scrubStoredNames(draft.episode, people);
  const clean: EpisodeText = { title: title.text, episode: body.text };
  return {
    title: clean.title,
    text: renderEpisode(clean, input),
    path: 'onDevice',
    fellBack,
    refused: error.code === 'refusal' ? 'refusal' : 'guardrailViolation',
    scrubbed: [...title.replaced, ...body.replaced],
    usage: NO_USAGE,
  };
}

/** Traits are free text from enrichment and may quote a name; nothing else in the input can. */
function scrubTraits(input: EpisodeInput, people: readonly EpisodePerson[]): EpisodeInput {
  const clean = (entries: CastEntry[]): CastEntry[] => entries.map((c) => ({ ...c, traits: c.traits.map((t) => scrubStoredNames(t, people).text) }));
  return { ...input, cast: clean(input.cast), offRoster: clean(input.offRoster) };
}

/**
 * One episode from the structured roster. The prompt never carries a stored first name (the
 * input has nicknames only, and traits are scrubbed first), and the answer is scrubbed of every
 * stored name before it is rendered, so the rule holds even against a model that writes one. A
 * PCC answer that is not an episode is written again on the device, like any other PCC failure.
 * A refusal from the device (PCC's already fell back) becomes the template recap (decision 010).
 */
export async function writeEpisode(rawInput: EpisodeInput, people: readonly EpisodePerson[], deps: WriteEpisodeDeps): Promise<WrittenEpisode> {
  const input = scrubTraits(rawInput, people);
  const request = {
    instructions: episodeInstructions(deps.pack),
    prompt: episodeUser(input),
    schema: EPISODE_SCHEMA,
    maximumResponseTokens: EPISODE_MAX_TOKENS,
    temperature: EPISODE_TEMPERATURE,
  };
  let fellBack: string | null = null;
  let result: RespondResult<unknown>;
  let path: ModelTarget;
  try {
    const first = await writeWithFallback<unknown>(request, {
      respond: deps.respond,
      choosePath: () => choosePath(deps),
      onProgress: deps.onProgress,
      onFellBack: (reason) => {
        fellBack = reason;
      },
      pccDeadlineMs: deps.pccDeadlineMs,
    });
    ({ result, path } = first);
    fellBack = first.fellBack;
    if (!parseEpisode(result.json) && path === 'privateCloudCompute') {
      deps.onProgress?.('writing:onDevice');
      fellBack = PCC_ANSWER_FELL_BACK;
      result = await deps.respond<unknown>({ ...request, target: 'onDevice' });
      path = 'onDevice';
    }
  } catch (error) {
    // Only the device's refusal reaches here: a PCC refusal already fell back to the device.
    if (!(error instanceof ContentBlockedError)) throw error;
    deps.onProgress?.('done');
    return refusedEpisode(input, people, error, fellBack);
  }
  const parsed = parseEpisode(result.json);
  if (!parsed) throw new EpisodeAnswerError();
  const title = scrubStoredNames(parsed.title, people);
  const body = scrubStoredNames(parsed.episode, people);
  const clean: EpisodeText = { title: title.text, episode: body.text };
  deps.onProgress?.('done');
  return {
    title: clean.title,
    text: renderEpisode(clean, input),
    path,
    fellBack,
    refused: null,
    scrubbed: [...title.replaced, ...body.replaced],
    usage: { inputTokens: result.inputTokens, outputTokens: result.outputTokens, seconds: result.seconds },
  };
}
