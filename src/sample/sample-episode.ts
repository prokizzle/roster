import type { EpisodeText } from '../episode/prompt';

/**
 * The bundled sample episode (goodparts-fzhh): prose approved by the coordinator under Nick's
 * delegation, so the sample needs no model. Every standing it states must match what the real
 * standings code computes from the sample weeks; `sample-content.test.ts` holds that.
 */
export const SAMPLE_EPISODE: EpisodeText = {
  title: 'New Shoes, Same Spot',
  episode: [
    "Deadlift Spotter skips Tuesday without a word and turns up Thursday in new shoes, same spot, so he's holding.",
    'Night Shift cancels dinner for a double shift, the third this month, and still holds his place.',
    "Most of your week is other people's schedules, and you're the one keeping track.",
    'Nobody leaves the roster.',
    'Next week, someone gets to explain the shoes.',
  ].join(' '),
};

/** Each nickname the prose names, with the standing the prose gives it. */
export const SAMPLE_EPISODE_STANDINGS: Readonly<Record<string, 'holding'>> = {
  'Deadlift Spotter': 'holding',
  'Night Shift': 'holding',
};
