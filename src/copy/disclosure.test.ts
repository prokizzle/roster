import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { episodeUser } from '../episode/prompt';
import { SAMPLE_WEEKS } from '../episode/sample-week';
import { scrubEvent } from '../observability/scrub';
import { sampleContent } from '../sample/sample-content';
import { DISCLOSURE } from './onboarding';

vi.mock('react-native-purchases', () => ({
  default: { configure: vi.fn(), setLogLevel: vi.fn() },
  LOG_LEVEL: { DEBUG: 'DEBUG', WARN: 'WARN' },
}));

const ROOT = join(__dirname, '..', '..');

/** Every non-test source file the app bundles. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}
const APP_SOURCES = [join(ROOT, 'App.tsx'), ...sources(join(ROOT, 'src')), ...sources(join(ROOT, 'modules'))];
const mentioning = (pattern: RegExp) => APP_SOURCES.filter((f) => pattern.test(readFileSync(f, 'utf8')));

/**
 * Each disclosure bullet is a claim about the code (goodparts-fzhh). These tests fail when the code
 * stops matching the claim; change the copy with the code, never one without the other.
 */
describe('the data disclosure matches the code', () => {
  it('has the five approved bullets', () => {
    expect(DISCLOSURE.bullets).toHaveLength(5);
  });

  it('1: notes and the roster go to no server (no network client, no backend SDK in the app)', () => {
    expect(DISCLOSURE.bullets[0]).toContain('no server');
    expect(mentioning(/\bfetch\(|XMLHttpRequest|WebSocket|@supabase\/|axios/)).toEqual([]);
  });

  it('2: episodes are written from nicknames, traits and standings, never the text of the notes', () => {
    expect(DISCLOSURE.bullets[1]).toContain('Never from your actual notes');
    const { input } = sampleContent();
    const prompt = episodeUser(input);
    for (const c of input.cast) expect(prompt).toContain(c.nickname);
    for (const week of SAMPLE_WEEKS) for (const [, context] of week.mentions) expect(prompt).not.toContain(context);
  });

  it('3: crash reports leave out what was written; no analytics SDK yet (goodparts-qh4z adds PostHog to this bullet)', () => {
    expect(DISCLOSURE.bullets[2]).not.toMatch(/PostHog/);
    expect(mentioning(/from ['"]posthog|require\(['"]posthog/)).toEqual([]);
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies).filter((d) => /posthog/i.test(d))).toEqual([]);
    const event = scrubEvent({
      message: 'Deadlift Spotter skipped Tuesday',
      exception: { values: [{ type: 'Error', value: 'Theo from the gym said no' }] },
      extra: { note: 'Night Shift cancelled dinner' },
      user: { username: 'Rhea' },
    });
    const sent = JSON.stringify(event);
    for (const text of ['Deadlift Spotter', 'Theo', 'Night Shift', 'Rhea']) expect(sent).not.toContain(text);
  });

  it('4: purchases go to RevenueCat under its own anonymous id, never ours', async () => {
    const { default: Purchases } = await import('react-native-purchases');
    const { configurePurchases } = await import('../purchases/configure');
    configurePurchases('appl_test_key');
    expect(Purchases.configure).toHaveBeenCalledWith({ apiKey: 'appl_test_key' });
    expect(mentioning(/appUserID|Purchases\.logIn/)).toEqual([]);
  });

  it('5: Settings has "Delete everything"', () => {
    expect(DISCLOSURE.bullets[4]).toContain('Delete everything in Settings');
    expect(readFileSync(join(ROOT, 'src/settings/SettingsScreen.tsx'), 'utf8')).toContain('SETTINGS.deleteAll');
  });
});
