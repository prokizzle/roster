import { describe, expect, it } from 'vitest';
import { loadSeedPack } from '../seed';
import { PAYWALL_COPY, planLabel, primaryLabel } from './copy';

describe('paywall copy', () => {
  it('builds each plan label from the store price string, never a hardcoded price', () => {
    expect(planLabel('annual', '$29.99', true)).toBe('Annual · $29.99 a year · first week free');
    expect(planLabel('annual', '$29.99', false)).toBe('Annual · $29.99 a year');
    expect(planLabel('monthly', '€4,99', true)).toBe('Monthly · €4,99 a month');
    expect(JSON.stringify(PAYWALL_COPY)).not.toMatch(/\d\.\d\d|\$|USD/);
  });

  it('names the primary button for the selected plan, promising the free week only when it applies', () => {
    expect(primaryLabel('annual', true)).toBe('Start free week');
    expect(primaryLabel('annual', false)).toBe('Subscribe');
    expect(primaryLabel('monthly', true)).toBe('Subscribe');
  });

  it('uses none of the seed pack’s forbidden show terms', () => {
    const text = JSON.stringify(PAYWALL_COPY).toLowerCase();
    for (const term of loadSeedPack().forbiddenTerms) {
      expect(text, term).not.toContain(term.toLowerCase());
    }
  });
});
