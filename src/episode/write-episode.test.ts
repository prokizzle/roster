import { describe, expect, it } from 'vitest';
import { ContentBlockedError } from '../../modules/foundation-models/src/errors';
import type { RespondResult } from '../../modules/foundation-models/src/types';
import { renderEpisode } from './prompt';
import { templateEpisode } from './template';
import { recordingRespond } from './test/recording-respond';
import { loadSeedPack } from '../seed';
import type { EpisodePerson } from './names';
import { writeEpisode } from './write-episode';
import type { EpisodeInput } from './standings';

const people: EpisodePerson[] = [
  { id: 'a', knownAs: 'Theo from the gym', nickname: 'Deadlift Spotter', firstName: 'Theo', aliases: ['gym Theo'] },
  { id: 'b', knownAs: 'Marcus the ER nurse', nickname: 'Night Shift', firstName: 'Marcus', aliases: ['the nurse'] },
];
const input: EpisodeInput = {
  weekStartsOn: '2026-09-14',
  cast: [
    { personId: 'a', nickname: 'Deadlift Spotter', kind: 'roster', traits: ['patient'], mentions: 2, mood: 'warm', rank: 1, lastRank: 2, standing: 'moved up' },
    { personId: 'b', nickname: 'Night Shift', kind: 'roster', traits: ['calm'], mentions: 1, mood: 'cool', rank: 2, lastRank: 1, standing: 'slipped' },
  ],
  offRoster: [],
  skippedWithoutNickname: 0,
};
const answer = (title: string, episode: string) => async (): Promise<RespondResult<unknown>> => {
  const json = { title, episode };
  return { content: JSON.stringify(json), json, inputTokens: 300, outputTokens: 120, seconds: 14.6 };
};
const onDevice = { availability: async () => ({ status: 'unavailable', reason: 'entitlementMissing' }) as const, quotaUsage: async () => ({ status: 'entitlementMissing' }) as const };

describe('writeEpisode', () => {
  it('sends only the structured roster, never a stored first name, and asks for the pack tone', async () => {
    const { respond, calls } = recordingRespond(answer('Week Two', 'Deadlift Spotter moved up.'));
    const out = await writeEpisode(input, people, { pack: loadSeedPack(), respond, ...onDevice });
    const req = calls[0];
    expect(req.target).toBe('onDevice');
    expect(req.prompt).not.toMatch(/\b(Theo|Marcus)\b/);
    expect(req.instructions).toContain('second person');
    expect(out).toMatchObject({ title: 'Week Two', path: 'onDevice', fellBack: null, scrubbed: [] });
    expect(out.text).toContain('1. Deadlift Spotter, moved up');
  });

  it('never lets a stored first name through, even when the model writes one', async () => {
    const { respond } = recordingRespond(answer('Theo Week', 'Theo showed up and marcus slipped.'));
    const out = await writeEpisode(input, people, { pack: loadSeedPack(), respond, ...onDevice });
    expect(out.text).not.toMatch(/\b(theo|marcus)\b/i);
    expect(out.title).toBe('Deadlift Spotter Week');
    expect(out.text).toContain('Deadlift Spotter showed up and Night Shift slipped.');
    expect(out.scrubbed).toEqual(['Theo', 'Theo', 'marcus']);
  });

  it('scrubs a stored name out of a trait before the prompt leaves the phone', async () => {
    const { respond, calls } = recordingRespond(answer('T', 'E'));
    const withTrait: EpisodeInput = { ...input, cast: [{ ...input.cast[0], traits: ["Theo's roommate", 'patient'] }, input.cast[1]] };
    await writeEpisode(withTrait, people, { pack: loadSeedPack(), respond, ...onDevice });
    expect(calls[0].prompt).not.toMatch(/Theo/);
    expect(calls[0].prompt).toContain("Deadlift Spotter's roommate, patient");
  });

  it('writes on the device when the PCC answer is not an episode', async () => {
    const pcc = { availability: async () => ({ status: 'available' }) as const, quotaUsage: async () => ({ status: 'belowLimit', approachingLimit: false, resetDate: null }) as const };
    const { respond, calls } = recordingRespond(async (req) =>
      req.target === 'privateCloudCompute' ? { content: '{}', json: {}, inputTokens: 1, outputTokens: 1, seconds: 1 } : answer('Device Week', 'Deadlift Spotter held.')(),
    );
    const out = await writeEpisode(input, people, { pack: loadSeedPack(), respond, ...pcc });
    expect(calls.map((c) => c.target)).toEqual(['privateCloudCompute', 'onDevice']);
    expect(out).toMatchObject({ title: 'Device Week', path: 'onDevice' });
    expect(out.fellBack).toMatch(/not an episode/);
  });

  it('refuses an answer that is not an episode', async () => {
    const { respond } = recordingRespond(async () => ({ content: '{}', json: {}, inputTokens: 1, outputTokens: 1, seconds: 1 }));
    await expect(writeEpisode(input, people, { pack: loadSeedPack(), respond, ...onDevice })).rejects.toThrow(/episode/);
  });

  it('reports progress phases in order', async () => {
    const phases: string[] = [];
    await writeEpisode(input, people, { pack: loadSeedPack(), respond: recordingRespond(answer('T', 'E')).respond, ...onDevice, onProgress: (p) => phases.push(p) });
    expect(phases).toEqual(['choosingPath', 'writing:onDevice', 'done']);
  });

  it('falls back to the template recap when the device model refuses, never an error (decision 010)', async () => {
    const { respond } = recordingRespond(async () => {
      throw new ContentBlockedError('guardrailViolation', 'blocked');
    });
    const out = await writeEpisode(input, people, { pack: loadSeedPack(), respond, ...onDevice });
    expect(out.refused).toBe('guardrailViolation');
    expect(out.path).toBe('onDevice');
    expect(out.title).toBe('Just the Standings, Babe');
    expect(out.text).toBe(renderEpisode(templateEpisode(input), input));
    expect(out.text).toContain('1. Deadlift Spotter, moved up');
    expect(out.usage).toEqual({ inputTokens: 0, outputTokens: 0, seconds: 0 });
  });

  it('falls back to the template when PCC refuses and the device refuses too', async () => {
    const pcc = { availability: async () => ({ status: 'available' }) as const, quotaUsage: async () => ({ status: 'belowLimit', approachingLimit: false, resetDate: null }) as const };
    const { respond, calls } = recordingRespond(async (req) => {
      throw new ContentBlockedError(req.target === 'privateCloudCompute' ? 'guardrailViolation' : 'refusal', 'no');
    });
    const out = await writeEpisode(input, people, { pack: loadSeedPack(), respond, ...pcc });
    expect(calls.map((c) => c.target)).toEqual(['privateCloudCompute', 'onDevice']);
    expect(out.refused).toBe('refusal');
    expect(out.fellBack).toBe('no');
  });

  it('scrubs the template recap too: a nickname that is another person’s first name does not reach the saved text', async () => {
    const ppl = [
      { id: 'a', knownAs: 'Sam', nickname: 'Quiet Hours', firstName: 'Sam', aliases: [] },
      { id: 'b', knownAs: 'the other one', nickname: 'Sam', firstName: null, aliases: [] },
    ];
    const collided: EpisodeInput = {
      weekStartsOn: '2026-11-02',
      cast: [
        { personId: 'b', nickname: 'Sam', kind: 'roster', traits: [], mentions: 2, mood: 'warm', rank: 1, lastRank: null, standing: 'new' },
        { personId: 'a', nickname: 'Quiet Hours', kind: 'roster', traits: [], mentions: 1, mood: 'mixed', rank: 2, lastRank: null, standing: 'new' },
      ],
      offRoster: [],
      skippedWithoutNickname: 0,
    };
    const { respond } = recordingRespond(async () => {
      throw new ContentBlockedError('refusal', 'no');
    });
    const out = await writeEpisode(collided, ppl, { pack: loadSeedPack(), respond, ...onDevice });
    expect(out.refused).toBe('refusal');
    // The recap prose is scrubbed like a written body; the standings list below it prints the roster's nicknames in both paths.
    expect(out.text.split('\nStandings\n')[0]).not.toMatch(/\bSam\b/);
    expect(out.scrubbed).toContain('Sam');
  });

  it('reports no refusal on a clean answer', async () => {
    const { respond } = recordingRespond(answer('Week Two', 'Deadlift Spotter moved up.'));
    const out = await writeEpisode(input, people, { pack: loadSeedPack(), respond, ...onDevice });
    expect(out.refused).toBeNull();
  });
});
