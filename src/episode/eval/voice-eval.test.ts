import { describe, expect, it } from 'vitest';
import type { RespondRequest, RespondResult } from '../../../modules/foundation-models/src/types';
import { ContentBlockedError } from '../../../modules/foundation-models/src/errors';
import { voiceIssues } from '../../copy/voice';
import { loadSeedPack } from '../../seed';
import { containsTerm } from '../../seed/schema';
import { renderEpisode } from '../prompt';
import { templateEpisode } from '../template';
import { recordingRespond } from '../test/recording-respond';
import { formatVoiceEvalReport, runVoiceEval } from './voice-eval';
import { VOICE_EVAL_WEEKS } from './voice-eval-weeks';

const pack = loadSeedPack();

const written = (req: RespondRequest): RespondResult<unknown> => {
  const json = { title: 'A Week, Babe', episode: `You had a week. ${req.prompt.split('\n')[2]?.split('|')[0].replace(/^\d+\. /, '').trim()} is the headline.` };
  return { content: JSON.stringify(json), json, inputTokens: 300, outputTokens: 90, seconds: 9 };
};

describe('the voice eval set', () => {
  it('has twelve or more synthetic weeks, each with a nickname-only cast and no forbidden term', () => {
    expect(VOICE_EVAL_WEEKS.length).toBeGreaterThanOrEqual(12);
    for (const week of VOICE_EVAL_WEEKS) {
      expect(week.input.cast.length, week.name).toBeGreaterThan(0);
      for (const c of [...week.input.cast, ...week.input.offRoster]) {
        expect(c.nickname).toMatch(/^[A-Z]/);
        expect(c.nickname).not.toMatch(/\b(Theo|Marcus|Priya|Devon|Rhea|Sam)\b/);
      }
      for (const term of pack.forbiddenTerms) expect(containsTerm(JSON.stringify(week), term), `${term} in ${week.name}`).toBe(false);
    }
  });

  it('runs on twelve consecutive real Mondays', () => {
    const dates = VOICE_EVAL_WEEKS.map((w) => w.input.weekStartsOn);
    for (const d of dates) expect(new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10)).toBe(d);
    for (let i = 1; i < dates.length; i++) expect(Date.parse(`${dates[i]}T00:00:00Z`) - Date.parse(`${dates[i - 1]}T00:00:00Z`)).toBe(7 * 86_400_000);
    expect(dates[0]).toBe('2026-01-05');
  });

  it('covers every standing at least once', () => {
    const standings = new Set(VOICE_EVAL_WEEKS.flatMap((w) => [...w.input.cast, ...w.input.offRoster].map((c) => c.standing)));
    expect([...standings].sort()).toEqual(['back on the roster', 'holding', 'moved up', 'new', 'off the roster', 'slipped']);
  });
});

describe('runVoiceEval', () => {
  it('runs every week on the device model even when PCC is available and under quota', async () => {
    const { respond, calls } = recordingRespond(async (req) => written(req));
    const report = await runVoiceEval({ pack, respond, weeks: VOICE_EVAL_WEEKS.slice(0, 2) });
    expect(calls.map((c) => c.target)).toEqual(['onDevice', 'onDevice']);
    expect(report.results.map((r) => r.path)).toEqual(['onDevice', 'onDevice']);
  });

  it('runs every week through the real prompt, counts refusals, and falls every refusal back to the template recap', async () => {
    const refuseOn = new Set([2, 5, 9]);
    const { respond, calls } = recordingRespond(async (req) => {
      const index = VOICE_EVAL_WEEKS.findIndex((w) => req.prompt.includes(`WEEK OF ${w.input.weekStartsOn}`));
      if (refuseOn.has(index)) throw new ContentBlockedError('guardrailViolation', 'blocked');
      return written(req);
    });
    const report = await runVoiceEval({ pack, respond });
    expect(calls).toHaveLength(VOICE_EVAL_WEEKS.length);
    for (const call of calls) expect(call.instructions).toContain('best friend');
    expect(report.weeks).toBe(VOICE_EVAL_WEEKS.length);
    expect(report.refusals).toBe(3);
    expect(report.refusalRate).toBeCloseTo(3 / VOICE_EVAL_WEEKS.length);
    expect(report.errors).toBe(0);
    for (const result of report.results) {
      if (result.outcome === 'refused') {
        const week = VOICE_EVAL_WEEKS.find((w) => w.name === result.week);
        expect(week).toBeDefined();
        if (week) expect(result.text).toBe(renderEpisode(templateEpisode(week.input), week.input));
      } else {
        expect(result.outcome).toBe('written');
      }
    }
  });

  it('flags a written answer that breaks a hard limit or a forbidden term, without failing the run', async () => {
    const { respond } = recordingRespond(async () => {
      const json = { title: 'Rose Ceremony', episode: 'He is such an ass, babe.' };
      return { content: JSON.stringify(json), json, inputTokens: 1, outputTokens: 1, seconds: 1 };
    });
    const report = await runVoiceEval({ pack, respond });
    expect(report.voiceIssues).toBe(VOICE_EVAL_WEEKS.length);
    expect(report.forbiddenTermHits).toBe(VOICE_EVAL_WEEKS.length);
    expect(report.results[0].issues).toEqual(expect.arrayContaining(['profanity: ass', 'forbidden term: rose', 'forbidden term: ceremony']));
  });

  it('counts a non-refusal failure as an error and keeps going', async () => {
    let n = 0;
    const { respond } = recordingRespond(async (req) => {
      n += 1;
      if (n === 1) throw new Error('bridge down');
      return written(req);
    });
    const report = await runVoiceEval({ pack, respond });
    expect(report.errors).toBe(1);
    expect(report.results[0]).toMatchObject({ outcome: 'error', text: '' });
    expect(report.results[0].issues[0]).toContain('Error');
  });

  it('formats a report a tester can share, with the rate on the first line and every week after it', async () => {
    const { respond } = recordingRespond(async (req) => written(req));
    const report = await runVoiceEval({ pack, respond });
    const text = formatVoiceEvalReport(report);
    expect(text.split('\n')[0]).toMatch(new RegExp(`^Voice eval: ${VOICE_EVAL_WEEKS.length} weeks, 0 refusals \\(0%\\), 0 errors, 0 voice issues, 0 forbidden terms$`));
    for (const week of VOICE_EVAL_WEEKS) expect(text).toContain(week.name);
    expect(voiceIssues(text)).toEqual([]);
  });
});
