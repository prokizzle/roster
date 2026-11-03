import type { ModelTarget } from '../../modules/foundation-models/src/types';
import type { SeedPack } from '../seed';
import { type EpisodePerson, scrubStoredNames } from './names';
import { choosePath, type EpisodeProgress, type PathProbes, type Respond, writeWithFallback } from './path';
import { EPISODE_MAX_TOKENS, EPISODE_SCHEMA, type EpisodeText, episodeInstructions, episodeUser, parseEpisode, renderEpisode } from './prompt';
import type { CastEntry, EpisodeInput } from './standings';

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
  let { result, path, fellBack } = await writeWithFallback<unknown>(request, {
    respond: deps.respond,
    choosePath: () => choosePath(deps),
    onProgress: deps.onProgress,
    pccDeadlineMs: deps.pccDeadlineMs,
  });
  let parsed = parseEpisode(result.json);
  if (!parsed && path === 'privateCloudCompute') {
    deps.onProgress?.('writing:onDevice');
    result = await deps.respond<unknown>({ ...request, target: 'onDevice' });
    path = 'onDevice';
    fellBack = PCC_ANSWER_FELL_BACK;
    parsed = parseEpisode(result.json);
  }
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
    scrubbed: [...title.replaced, ...body.replaced],
    usage: { inputTokens: result.inputTokens, outputTokens: result.outputTokens, seconds: result.seconds },
  };
}
