import { describe, expect, it } from 'vitest';
import { dayLabel, weekLabel } from './dates';

describe('note dates (goodparts-4h8f)', () => {
  it('labels a day with its weekday, date and month', () => {
    expect(dayLabel('2026-11-02')).toBe('Mon 2 Nov');
    expect(dayLabel('2026-11-08')).toBe('Sun 8 Nov');
  });

  it('labels a week within one month, or across two', () => {
    expect(weekLabel('2026-11-02')).toBe('2–8 Nov');
    expect(weekLabel('2026-11-30')).toBe('30 Nov – 6 Dec');
    expect(weekLabel('2026-12-28')).toBe('28 Dec – 3 Jan');
  });
});
