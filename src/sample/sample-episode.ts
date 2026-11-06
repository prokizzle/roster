import type { EpisodeText } from '../episode/prompt';

/**
 * The bundled sample episode (goodparts-fzhh; voiced in goodparts-9yfm from Nick's design), so
 * the sample needs no model. Every standing it states must match what the real
 * standings code computes from the sample weeks; `sample-content.test.ts` holds that.
 */
export const SAMPLE_EPISODE: EpisodeText = {
  title: 'New Shoes, Same Spot',
  episode: [
    "Deadlift Spotter ghosts Tuesday, no text, nothing, then strolls in Thursday in brand-new shoes like we wouldn't notice.",
    "Somehow he's holding.",
    'Night Shift cancels dinner for a double shift.',
    "Third time this month, babe, and he's still holding, which is me being generous.",
    "You spent the whole week managing other people's calendars.",
    'Nobody gets cut.',
    'Next week, someone explains the shoes.',
  ].join(' '),
};

/** Each nickname the prose names, with the standing the prose gives it. */
export const SAMPLE_EPISODE_STANDINGS: Readonly<Record<string, 'holding'>> = {
  'Deadlift Spotter': 'holding',
  'Night Shift': 'holding',
};
