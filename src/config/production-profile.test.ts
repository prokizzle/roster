import { readFileSync } from 'node:fs';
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

describe('the production EAS profile', () => {
  it('claims the Private Cloud Compute entitlement', () => {
    expect(production.env[PCC_FLAG]).toBe('1');
  });

  it('never sets the sample-week flag', () => {
    expect(Object.keys(production.env)).not.toContain(SAMPLE_WEEK_FLAG);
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
