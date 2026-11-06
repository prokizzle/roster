import { voiceIssues } from '../../copy/voice';
import { containsTerm } from '../../seed/schema';
import { type WriteEpisodeDeps, writeEpisode } from '../write-episode';
import { VOICE_EVAL_WEEKS, type VoiceEvalWeek } from './voice-eval-weeks';

/**
 * The voice eval (goodparts-9yfm, decision 010): every synthetic week through the real episode
 * path, on the phone, counting the model's refusals and checking each answer against the hard
 * limits and the forbidden terms. A refusal is a result, not a failure: `writeEpisode` already
 * fell it back to the template recap, and this records that it did. Nothing here reads the
 * store or a real week.
 *
 * The eval always runs the on-device model. Its guardrails are the ones that refuse the voice;
 * a phone entitled to Private Cloud Compute would otherwise measure the larger model's rate and
 * report the wrong number. The probes passed in are replaced, not consulted.
 */

export type VoiceEvalOutcome = 'written' | 'refused' | 'error';

export interface VoiceEvalResult {
  readonly week: string;
  readonly outcome: VoiceEvalOutcome;
  readonly path: string;
  /** The share text as written, or the template recap after a refusal; empty on an error. */
  readonly text: string;
  readonly issues: readonly string[];
  readonly seconds: number;
}

export interface VoiceEvalReport {
  readonly weeks: number;
  readonly refusals: number;
  readonly refusalRate: number;
  readonly errors: number;
  readonly voiceIssues: number;
  readonly forbiddenTermHits: number;
  readonly results: readonly VoiceEvalResult[];
}

export interface VoiceEvalDeps extends Omit<WriteEpisodeDeps, 'onProgress' | 'availability' | 'quotaUsage'> {
  weeks?: readonly VoiceEvalWeek[];
  onWeek?(done: number, total: number): void;
}

/** Probes that keep `writeWithFallback` on the device model: PCC is reported as not entitled. */
const DEVICE_ONLY: Pick<WriteEpisodeDeps, 'availability' | 'quotaUsage'> = {
  availability: async () => ({ status: 'unavailable', reason: 'entitlementMissing' }),
  quotaUsage: async () => ({ status: 'entitlementMissing' }),
};

const issuesIn = (text: string, forbiddenTerms: readonly string[]): string[] => [
  ...voiceIssues(text).map((i) => `${i.kind}: ${i.term}`),
  ...forbiddenTerms.filter((term) => containsTerm(text, term)).map((term) => `forbidden term: ${term}`),
];

async function evalWeek(week: VoiceEvalWeek, { weeks: _weeks, onWeek: _onWeek, ...deps }: VoiceEvalDeps): Promise<VoiceEvalResult> {
  try {
    const out = await writeEpisode(week.input, [], { ...deps, ...DEVICE_ONLY });
    const outcome: VoiceEvalOutcome = out.refused === null ? 'written' : 'refused';
    return { week: week.name, outcome, path: out.refused === null ? out.path : `template after ${out.refused}`, text: out.text, issues: issuesIn(out.text, deps.pack.forbiddenTerms), seconds: out.usage.seconds };
  } catch (error) {
    const name = error instanceof Error ? error.name : 'Error';
    return { week: week.name, outcome: 'error', path: 'none', text: '', issues: [`${name}: ${error instanceof Error ? error.message : String(error)}`], seconds: 0 };
  }
}

export async function runVoiceEval(deps: VoiceEvalDeps): Promise<VoiceEvalReport> {
  const weeks = deps.weeks ?? VOICE_EVAL_WEEKS;
  const results: VoiceEvalResult[] = [];
  for (const [i, week] of weeks.entries()) {
    deps.onWeek?.(i, weeks.length);
    results.push(await evalWeek(week, deps));
  }
  const count = (outcome: VoiceEvalOutcome): number => results.filter((r) => r.outcome === outcome).length;
  const refusals = count('refused');
  return {
    weeks: weeks.length,
    refusals,
    refusalRate: weeks.length === 0 ? 0 : refusals / weeks.length,
    errors: count('error'),
    voiceIssues: results.filter((r) => r.issues.some((i) => !i.startsWith('forbidden term') && r.outcome !== 'error')).length,
    forbiddenTermHits: results.filter((r) => r.issues.some((i) => i.startsWith('forbidden term'))).length,
    results,
  };
}

/** The report as a tester shares it from the phone: the rate first, then every week's outcome and text. */
export function formatVoiceEvalReport(report: VoiceEvalReport): string {
  const pct = `${Math.round(report.refusalRate * 100)}%`;
  const head = `Voice eval: ${report.weeks} weeks, ${report.refusals} refusals (${pct}), ${report.errors} errors, ${report.voiceIssues} voice issues, ${report.forbiddenTermHits} forbidden terms`;
  const body = report.results.map((r) => {
    const issues = r.issues.length === 0 ? '' : `\n  issues: ${r.issues.join('; ')}`;
    return `\n## ${r.week}\n${r.outcome} · ${r.path} · ${r.seconds.toFixed(1)} s${issues}\n${r.text}`;
  });
  return [head, ...body].join('\n');
}
