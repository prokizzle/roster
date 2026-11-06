import { describe, expect, it } from 'vitest';
import { episodeInputsChanged } from './episode-inputs';

const t0 = '2026-11-03T00:00:00.000Z';
const t1 = '2026-11-03T00:00:01.000Z';

describe('episodeInputsChanged (goodparts-4uq0)', () => {
  const stored = { writtenAt: t1, inputs: [{ weekId: 'w1', revision: 0 }, { weekId: 'w2', revision: 3 }] };
  const same = [
    { weekId: 'w2', revision: 3, extractedAt: t0 },
    { weekId: 'w1', revision: 0, extractedAt: t0 },
  ];

  it('is false when the same weeks sit at the same revisions, in any order', () => {
    expect(episodeInputsChanged(stored, same)).toBe(false);
  });

  it('is true when an input week\u2019s revision moved', () => {
    expect(episodeInputsChanged(stored, [same[0], { ...same[1], revision: 1 }])).toBe(true);
  });

  it('is true when an input week was extracted after the episode was written', () => {
    expect(episodeInputsChanged(stored, [same[0], { ...same[1], extractedAt: '2026-11-03T00:00:02.000Z' }])).toBe(true);
  });

  it('is true when a week joined or left the inputs', () => {
    expect(episodeInputsChanged(stored, [...same, { weekId: 'w0', revision: 0, extractedAt: t0 }])).toBe(true);
    expect(episodeInputsChanged(stored, [same[0]])).toBe(true);
  });

  it('is true for an episode written before inputs were recorded', () => {
    expect(episodeInputsChanged({ writtenAt: t1, inputs: [] }, same)).toBe(true);
  });
});
