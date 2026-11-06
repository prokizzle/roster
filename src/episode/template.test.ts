import { describe, expect, it } from 'vitest';
import { loadSeedPack } from '../seed';
import { containsTerm } from '../seed/schema';
import { voiceIssues } from '../copy/voice';
import type { EpisodeInput } from './standings';
import { templateEpisode } from './template';

const input: EpisodeInput = {
  weekStartsOn: '2026-09-14',
  cast: [
    { personId: 'a', nickname: 'Deadlift Spotter', kind: 'roster', traits: ['patient'], mentions: 2, mood: 'warm', rank: 1, lastRank: 2, standing: 'moved up' },
    { personId: 'd', nickname: 'The Architect', kind: 'roster', traits: [], mentions: 2, mood: 'mixed', rank: 2, lastRank: null, standing: 'new' },
    { personId: 'b', nickname: 'Night Shift', kind: 'roster', traits: ['calm'], mentions: 1, mood: 'cool', rank: 3, lastRank: 1, standing: 'slipped' },
    { personId: 'e', nickname: 'Oat Milk', kind: 'roster', traits: [], mentions: 1, mood: 'warm', rank: 4, lastRank: 4, standing: 'holding' },
    { personId: 'f', nickname: 'Rooftop', kind: 'roster', traits: [], mentions: 1, mood: 'warm', rank: 5, lastRank: null, standing: 'back on the roster' },
  ],
  offRoster: [{ personId: 'c', nickname: 'Fourth Street', kind: 'roster', traits: [], mentions: 0, mood: 'mixed', rank: null, lastRank: 3, standing: 'off the roster' }],
  skippedWithoutNickname: 0,
};

describe('templateEpisode', () => {
  it('writes one voiced sentence per standing, in rank order, then who left, then the closing', () => {
    const text = templateEpisode(input);
    expect(text.title).toBe('Just the Standings, Babe');
    expect(text.episode.split(/(?<=[.!?])\s+/)).toEqual([
      'Deadlift Spotter moved up.',
      'Noted.',
      "The Architect is new this week.",
      "We'll see.",
      'Night Shift slipped.',
      'I said nothing.',
      'Oat Milk is holding.',
      "Don't get comfortable.",
      'Rooftop is back on the roster.',
      'Bold.',
      'Fourth Street is off the roster.',
      'Moment of silence.',
      "I'm keeping the commentary to myself this week.",
      'Next week, I talk.',
    ]);
  });

  it('says nobody gets cut when nobody left', () => {
    expect(templateEpisode({ ...input, offRoster: [] }).episode).toContain('Nobody gets cut.');
  });

  it('uses nicknames only, stays inside the hard limits and the forbidden terms, and needs no model', () => {
    const text = templateEpisode(input);
    expect(voiceIssues(`${text.title} ${text.episode}`)).toEqual([]);
    for (const term of loadSeedPack().forbiddenTerms) expect(containsTerm(text.episode, term), term).toBe(false);
    expect(text.episode).not.toMatch(/\b(Theo|Marcus)\b/);
  });
});
