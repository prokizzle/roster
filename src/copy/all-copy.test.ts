import { describe, expect, it } from 'vitest';
import { SAMPLE_EPISODE } from '../sample/sample-episode';
import { containsTerm } from '../seed/schema';
import { loadSeedPack } from '../seed';
import { EPISODE_COPY, TEMPLATE_RECAP, VOICE_EVAL_COPY } from './episode';
import { EXTRACTION_COPY } from './extraction';
import { NOTES_COPY } from './notes';
import { DISCLOSURE, MODEL_UNAVAILABLE, noteCountRecap, READY, WELCOME } from './onboarding';
import { PAYWALL_COPY, planLabel, primaryLabel } from './paywall';
import { ROSTER, weekOf } from './roster';
import { SAMPLE } from './sample';
import { SETTINGS, versionLine } from './settings';
import { stringsIn, voiceIssues } from './voice';

/** Every bundled string, with each function called on sample arguments. */
const ALL_STRINGS: readonly string[] = [
  ...stringsIn([EPISODE_COPY, TEMPLATE_RECAP, VOICE_EVAL_COPY, EXTRACTION_COPY, NOTES_COPY, ROSTER, DISCLOSURE, MODEL_UNAVAILABLE, READY, WELCOME, PAYWALL_COPY, SAMPLE, SETTINGS]),
  noteCountRecap(1),
  noteCountRecap(4),
  NOTES_COPY.noteTooLong(2000),
  EXTRACTION_COPY.progress(0, 3),
  EXTRACTION_COPY.pastWeek.blocked('2026-10-26'),
  EXTRACTION_COPY.pastWeek.tooLong('2026-10-26'),
  EXTRACTION_COPY.pastWeek.model('2026-10-26'),
  VOICE_EVAL_COPY.running(0, 12),
  planLabel('annual', '$29.99', true),
  planLabel('annual', '$29.99', false),
  planLabel('monthly', '€4,99', true),
  primaryLabel('annual', true),
  primaryLabel('monthly', true),
  weekOf('2026-11-02'),
  versionLine('0.1.0'),
  SAMPLE_EPISODE.title,
  SAMPLE_EPISODE.episode,
];

describe('every Roster string', () => {
  const pack = loadSeedPack();

  it('is accounted for', () => {
    expect(ALL_STRINGS.length).toBeGreaterThan(80);
  });

  it('stays inside the hard limits: no slurs, nothing past damn or hell, nothing about bodies, nothing explicit', () => {
    for (const text of ALL_STRINGS) expect(voiceIssues(text), text).toEqual([]);
  });

  it("uses none of the seed pack's forbidden show terms", () => {
    for (const text of ALL_STRINGS) for (const term of pack.forbiddenTerms) expect(containsTerm(text, term), `${term} in ${text}`).toBe(false);
  });

  it('never uses a first name from the synthetic cast', () => {
    for (const text of ALL_STRINGS) expect(text).not.toMatch(/\b(Theo|Marcus|Priya)\b/);
  });

  it('is never cruel to the user: she is teased, not told what she did wrong', () => {
    for (const text of ALL_STRINGS) expect(text).not.toMatch(/\byou (should|shouldn't|need to stop|always|never)\b/i);
  });
});
