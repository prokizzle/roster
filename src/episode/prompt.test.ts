import { describe, expect, it } from 'vitest';
import { voiceIssues } from '../copy/voice';
import { loadSeedPack } from '../seed';
import { EPISODE_SCHEMA, episodeInstructions, episodeUser, parseEpisode, renderEpisode } from './prompt';
import type { EpisodeInput } from './standings';

const input: EpisodeInput = {
  weekStartsOn: '2026-09-14',
  cast: [
    { personId: 'a', nickname: 'Deadlift Spotter', kind: 'roster', traits: ['patient', 'shows up'], mentions: 2, mood: 'warm', rank: 1, lastRank: 2, standing: 'moved up' },
    { personId: 'd', nickname: 'The Architect', kind: 'roster', traits: ['slow burn'], mentions: 2, mood: 'mixed', rank: 2, lastRank: null, standing: 'new' },
    { personId: 'b', nickname: 'Night Shift', kind: 'roster', traits: ['calm'], mentions: 1, mood: 'cool', rank: 3, lastRank: 1, standing: 'slipped' },
  ],
  offRoster: [{ personId: 'c', nickname: 'Fourth Street', kind: 'roster', traits: ['late'], mentions: 0, mood: 'mixed', rank: null, lastRank: 3, standing: 'off the roster' }],
  skippedWithoutNickname: 0,
};
const pack = loadSeedPack();

describe('episodeInstructions', () => {
  it('carries every tone line of the seed pack, the nickname rule and the forbidden terms', () => {
    const text = episodeInstructions(pack);
    for (const line of pack.episode.tone) expect(text).toContain(line);
    expect(text).toMatch(/only the nicknames/i);
    for (const term of pack.forbiddenTerms) expect(text.toLowerCase()).toContain(term);
  });
});

describe('episodeUser', () => {
  it('lists the cast by rank with standing, mood, traits and mention count, and the people off the roster', () => {
    const text = episodeUser(input);
    expect(text).toContain('WEEK OF 2026-09-14');
    expect(text).toMatch(/1\. Deadlift Spotter .*moved up \(2 → 1\)/);
    expect(text).toMatch(/2\. The Architect .*new this week/);
    expect(text).toMatch(/3\. Night Shift .*slipped \(1 → 3\)/);
    expect(text).toContain('OFF THE ROSTER: Fourth Street');
    expect(text).toContain('traits: patient, shows up');
    expect(text).toContain('mentions: 2');
  });

  it('says so when nobody is off the roster', () => {
    expect(episodeUser({ ...input, offRoster: [] })).toContain('OFF THE ROSTER: nobody');
  });
});

describe('parseEpisode and renderEpisode', () => {
  it('needs a title and a body, and trims them', () => {
    expect(parseEpisode({ title: ' Week Two ', episode: ' Text. ' })).toEqual({ title: 'Week Two', episode: 'Text.' });
    expect(parseEpisode({ title: '', episode: 'x' })).toBeNull();
    expect(parseEpisode(null)).toBeNull();
    expect(EPISODE_SCHEMA.required).toEqual(['title', 'episode']);
  });

  it('renders the share text: title, body, standings in plain words, off the roster', () => {
    const text = renderEpisode({ title: 'The Spotter Rises', episode: 'You had a week.' }, input);
    expect(text.split('\n')).toEqual([
      'The Spotter Rises',
      '',
      'You had a week.',
      '',
      'Standings',
      '1. Deadlift Spotter, moved up',
      '2. The Architect, new this week',
      '3. Night Shift, slipped',
      'Off the roster: Fourth Street',
    ]);
  });
});

describe('the voice in the instructions (goodparts-9yfm)', () => {
  it('carries the persona, the hard limits and the fallback rule, inside the forbidden terms', () => {
    const text = episodeInstructions(pack);
    expect(text).toMatch(/best friend/);
    expect(text).toMatch(/babe/);
    expect(text).toMatch(/second person/);
    expect(text).toMatch(/damn/);
    expect(text).toMatch(/never cruel/i);
    expect(text).toMatch(/no advice/i);
    for (const line of pack.episode.tone) expect(voiceIssues(line), line).toEqual([]);
  });
});
