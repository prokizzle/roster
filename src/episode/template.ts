import { TEMPLATE_RECAP } from '../copy/episode';
import type { EpisodeText } from './prompt';
import type { EpisodeInput } from './standings';

/**
 * The template recap (goodparts-9yfm, decision 010): the week's episode written from the
 * standings alone, in the voice, when the model refuses the week. No model runs, so a guardrail
 * refusal is never an error on screen; the standings under the prose come from `renderEpisode`
 * as for any episode. Every sentence is a bundled string with the nickname filled in.
 */
export function templateEpisode(input: EpisodeInput): EpisodeText {
  const line = (nickname: string, standing: keyof typeof TEMPLATE_RECAP.standing): string => TEMPLATE_RECAP.standing[standing].replace('{n}', nickname);
  const cast = input.cast.map((c) => line(c.nickname, c.standing));
  const gone = input.offRoster.length === 0 ? [TEMPLATE_RECAP.nobodyLeft] : input.offRoster.map((c) => line(c.nickname, 'off the roster'));
  return { title: TEMPLATE_RECAP.title, episode: [...cast, ...gone, TEMPLATE_RECAP.closing].join(' ') };
}
