import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isSampleWeekEnabled, SAMPLE_WEEK_FLAG } from './sample-week';

const easJson = JSON.parse(readFileSync(resolve(process.cwd(), 'eas.json'), 'utf8'));
const appJson = JSON.parse(readFileSync(resolve(process.cwd(), 'app.json'), 'utf8')).expo;
const envOf = (profile: string): Record<string, string | undefined> => easJson.build[profile]?.env ?? {};

describe('the sample-week gate', () => {
  it('is on only for the literal "1"', () => {
    expect(isSampleWeekEnabled('1')).toBe(true);
    expect(isSampleWeekEnabled(' 1\n')).toBe(true);
    expect(isSampleWeekEnabled('true')).toBe(false);
    expect(isSampleWeekEnabled('')).toBe(false);
    expect(isSampleWeekEnabled(undefined)).toBe(false);
  });

  it('is set by the testflight build profile and by no other', () => {
    expect(SAMPLE_WEEK_FLAG).toBe('EXPO_PUBLIC_ROSTER_SAMPLE_WEEK');
    expect(isSampleWeekEnabled(envOf('testflight')[SAMPLE_WEEK_FLAG])).toBe(true);
    for (const profile of Object.keys(easJson.build).filter((p) => p !== 'testflight')) {
      expect(isSampleWeekEnabled(envOf(profile)[SAMPLE_WEEK_FLAG]), profile).toBe(false);
    }
    expect(envOf('production')[SAMPLE_WEEK_FLAG]).toBeUndefined();
  });

  it('app.json names the Apple team so EAS asks nothing about it', () => {
    expect(appJson.ios.appleTeamId).toBe('ABCDE12345');
  });
});
