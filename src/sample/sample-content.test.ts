import { describe, expect, it } from 'vitest';
import { loadSeedPack } from '../seed';
import { sampleContent } from './sample-content';
import { SAMPLE_EPISODE, SAMPLE_EPISODE_STANDINGS } from './sample-episode';

describe('sampleContent', () => {
  const content = sampleContent();

  it('agrees with the standings the real code computes from the sample weeks', () => {
    const computed = Object.fromEntries(content.input.cast.map((c) => [c.nickname, c.standing]));
    expect(computed).toEqual(SAMPLE_EPISODE_STANDINGS);
    // "Nobody leaves the roster."
    expect(content.input.offRoster).toEqual([]);
  });

  it('names only cast nicknames and nobody the episode would not see', () => {
    for (const person of content.people) {
      const inCast = content.input.cast.some((c) => c.nickname === person.nickname);
      expect(SAMPLE_EPISODE.episode.includes(person.nickname), person.nickname).toBe(inCast);
    }
  });

  it('keeps to the seed pack: five to eight sentences, no forbidden term, no first name', () => {
    const sentences = SAMPLE_EPISODE.episode.split(/(?<=[.!?])\s+/);
    expect(sentences.length).toBeGreaterThanOrEqual(5);
    expect(sentences.length).toBeLessThanOrEqual(8);
    const text = `${SAMPLE_EPISODE.title} ${SAMPLE_EPISODE.episode}`.toLowerCase();
    for (const term of loadSeedPack().forbiddenTerms) expect(text, term).not.toContain(term);
    for (const name of ['theo', 'marcus', 'priya']) expect(text).not.toContain(name);
  });

  it('renders the share text with the computed standings under the prose', () => {
    expect(content.episode.title).toBe('New Shoes, Same Spot');
    expect(content.episode.text).toContain('Standings\n1. Deadlift Spotter, holding\n2. Night Shift, holding');
  });

  it('lists the whole synthetic cast on the roster, friends included', () => {
    expect(content.people.map((p) => p.nickname)).toEqual(['Deadlift Spotter', 'Night Shift', 'Spreadsheet Queen']);
  });
});
