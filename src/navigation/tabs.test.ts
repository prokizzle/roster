import { describe, expect, it } from 'vitest';
import { DEFAULT_TAB, isTabKey, TABS, withVisited } from './tabs';

describe('tabs', () => {
  it('lists Notes, Roster, Episode and Settings in bar order, with unique keys', () => {
    expect(TABS.map((t) => t.label)).toEqual(['Notes', 'Roster', 'Episode', 'Settings']);
    expect(new Set(TABS.map((t) => t.key)).size).toBe(TABS.length);
  });

  it('opens on Notes', () => {
    expect(DEFAULT_TAB).toBe('notes');
  });

  it('recognises only the four tab keys', () => {
    expect(isTabKey('episode')).toBe(true);
    expect(isTabKey('Episode')).toBe(false);
    expect(isTabKey('paywall')).toBe(false);
    expect(isTabKey(undefined)).toBe(false);
  });

  it('adds a tab to the visited list once, without mutating the old list', () => {
    const before = ['notes'] as const;
    const after = withVisited(before, 'episode');
    expect(after).toEqual(['notes', 'episode']);
    expect(before).toEqual(['notes']);
    expect(withVisited(after, 'episode')).toBe(after);
  });
});
