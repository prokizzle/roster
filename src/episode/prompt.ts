import type { SeedPack } from '../seed';
import type { CastEntry, EpisodeInput } from './standings';

/**
 * The episode prompt (goodparts-0pp). Instructions come from the seed pack's tone lines
 * (goodparts-ahy) plus the nickname rule and the forbidden terms; the user turn is the ranked
 * cast with standings. The answer is a title and a body; the share text appends the standings
 * in plain words, written here, not by the model.
 */

export const EPISODE_MAX_TOKENS = 600;

export const EPISODE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string', description: 'two to six words, no nickname required' },
    episode: { type: 'string', description: 'five to eight sentences, second person, present tense' },
  },
  required: ['title', 'episode'],
} as const;

export interface EpisodeText {
  title: string;
  episode: string;
}

export function episodeInstructions(pack: SeedPack): string {
  return [
    "You write this week's episode of a woman's private dating roster, for her eyes and her group chat.",
    'Tone:',
    ...pack.episode.tone.map((line) => `- ${line}`),
    'Use only the nicknames in the CAST lines, exactly as written. Never a first name, surname, initial or workplace, even if you can guess one.',
    'Use only what the CAST lines say: standings, mood, traits and how often each person came up. Invent no events.',
    `Never use these words: ${pack.forbiddenTerms.join(', ')}.`,
    'Answer as JSON: {"title": string, "episode": string}.',
  ].join('\n');
}

const standingLabel = (c: CastEntry): string => {
  if (c.standing === 'new') return 'new this week';
  if (c.lastRank !== null && c.rank !== null && c.standing !== 'back on the roster') return `${c.standing} (${c.lastRank} → ${c.rank})`;
  return c.standing;
};

export function episodeUser(input: EpisodeInput): string {
  const cast = input.cast.map(
    (c) => `${c.rank}. ${c.nickname} | ${standingLabel(c)} | mood: ${c.mood} | traits: ${c.traits.join(', ') || 'none noted'} | mentions: ${c.mentions}`,
  );
  const off = input.offRoster.length === 0 ? 'nobody' : input.offRoster.map((c) => c.nickname).join(', ');
  return [`WEEK OF ${input.weekStartsOn}`, 'CAST:', ...cast, `OFF THE ROSTER: ${off}`].join('\n');
}

export function parseEpisode(payload: unknown): EpisodeText | null {
  if (!payload || typeof payload !== 'object') return null;
  const { title, episode } = payload as Record<string, unknown>;
  if (typeof title !== 'string' || typeof episode !== 'string') return null;
  const t = title.trim();
  const e = episode.trim();
  return t && e ? { title: t, episode: e } : null;
}

/** The plain text she shares: title, body, standings in plain words. */
export function renderEpisode(text: EpisodeText, input: EpisodeInput): string {
  const lines = [text.title, '', text.episode, '', 'Standings', ...input.cast.map((c) => `${c.rank}. ${c.nickname}, ${standingLabel(c).replace(/ \(.*\)$/, '')}`)];
  if (input.offRoster.length > 0) lines.push(`Off the roster: ${input.offRoster.map((c) => c.nickname).join(', ')}`);
  return lines.join('\n');
}
