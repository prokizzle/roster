import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SAMPLE_WEEK_FLAG } from './sample-week';

// The store build reads the `production` profile in eas.json (goodparts-45ac). It must claim the
// Private Cloud Compute entitlement, which the episode's PCC upgrade needs (decision 005), and
// must never render the TestFlight-only sample week. The 1.0.0 marketing version is set in the
// build worktree at release time, never on main, so it is not asserted here.

const easJson = JSON.parse(readFileSync(resolve(process.cwd(), 'eas.json'), 'utf8'));
const production = easJson.build.production;
const PCC_FLAG = 'ROSTER_PCC_ENTITLEMENT';

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = resolve(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('the production EAS profile', () => {
  it('claims the Private Cloud Compute entitlement', () => {
    expect(production.env[PCC_FLAG]).toBe('1');
  });

  it('never sets the sample-week flag', () => {
    expect(Object.keys(production.env)).not.toContain(SAMPLE_WEEK_FLAG);
  });

  it('never renders the voice eval panel: it hangs off the same flag, from the Episode tab only (decision 010)', () => {
    const src = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
    const screen = src('src/episode/EpisodeScreen.tsx');
    expect(screen).toMatch(/const sampleWeek = isSampleWeekEnabled\(process\.env\.EXPO_PUBLIC_ROSTER_SAMPLE_WEEK\)/);
    expect(screen).toMatch(/sampleWeek \? <VoiceEvalPanel /);
    // No other screen may mount the panel.
    const importers = sources(resolve(process.cwd(), 'src')).filter((f) => !/\.test\.tsx?$/.test(f) && /from '[^']*VoiceEvalPanel'/.test(src(f)));
    expect(importers.map((f) => f.replace(`${process.cwd()}/`, ''))).toEqual(['src/episode/EpisodeScreen.tsx']);
  });

  it('the voice eval reads synthetic weeks only, never the store', () => {
    for (const file of sources(resolve(process.cwd(), 'src/episode/eval')).filter((f) => !/\.test\.tsx?$/.test(f))) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(/from '[^']*\/store\//);
      expect(text, file).not.toMatch(/openAppStore|RosterStore|listWeeks|mentionsForWeek|notesForWeek/);
    }
  });

  it('publishes to the production channel and auto-increments the build number', () => {
    expect(production.channel).toBe('production');
    expect(production.autoIncrement).toBe(true);
    expect(easJson.cli.appVersionSource).toBe('remote');
  });

  it('pins every build image in every profile', () => {
    for (const [name, profile] of Object.entries<Record<string, { image?: string } | undefined>>(easJson.build)) {
      for (const platform of ['ios', 'android'] as const) {
        const image = profile[platform]?.image;
        if (image === undefined) continue;
        expect(image, `${name}.${platform}`).not.toMatch(/^(latest|default)$/);
        expect(image, `${name}.${platform}`).toMatch(/\d/);
      }
    }
    expect(production.ios.image).toBe(easJson.build.testflight.ios.image);
  });
});
