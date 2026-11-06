import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FREE_EPISODES_FLAG, isFreeEpisodesEnabled } from './free-episodes';

const easJson = JSON.parse(readFileSync(resolve(process.cwd(), 'eas.json'), 'utf8'));
const src = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

// The sideload build (goodparts-oak6, decision 012) makes the episode free: RevenueCat is never
// configured and the paywall never renders. Every EAS profile keeps the paywall.
describe('the free-episodes gate', () => {
  it('is on only for the literal "1"', () => {
    expect(FREE_EPISODES_FLAG).toBe('EXPO_PUBLIC_ROSTER_FREE_EPISODES');
    expect(isFreeEpisodesEnabled('1')).toBe(true);
    expect(isFreeEpisodesEnabled(' 1\n')).toBe(true);
    expect(isFreeEpisodesEnabled('true')).toBe(false);
    expect(isFreeEpisodesEnabled('')).toBe(false);
    expect(isFreeEpisodesEnabled(undefined)).toBe(false);
  });

  it('is set by no EAS profile, and neither is the sideload variant', () => {
    for (const [name, profile] of Object.entries<{ env?: Record<string, string> }>(easJson.build)) {
      expect(Object.keys(profile.env ?? {}), name).not.toContain(FREE_EPISODES_FLAG);
      expect(Object.keys(profile.env ?? {}), name).not.toContain('ROSTER_VARIANT');
    }
  });

  it('App.tsx reads it literally, skips RevenueCat when it is on, and hands it to the gate', () => {
    const app = src('App.tsx');
    expect(app).toMatch(/const episodesFree = isFreeEpisodesEnabled\(process\.env\.EXPO_PUBLIC_ROSTER_FREE_EPISODES\)/);
    expect(app).toMatch(/const purchasesConfigured = episodesFree \? false : configurePurchases\(\)/);
    expect(app).toMatch(/<EpisodeGate episodesFree=\{episodesFree\} purchasesConfigured=\{purchasesConfigured\}/);
    expect(app).toMatch(/<SettingsScreen episodesFree=\{episodesFree\} purchasesConfigured=\{purchasesConfigured\}/);
  });
});
