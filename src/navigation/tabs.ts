/**
 * The app's four sections (goodparts-n4lq). Order is the tab bar's order, left to right.
 * Plain data so the shell, the tab bar and their tests share one list.
 */
export const TABS = [
  { key: 'notes', label: 'Notes' },
  { key: 'roster', label: 'Roster' },
  { key: 'episode', label: 'Episode' },
  { key: 'settings', label: 'Settings' },
] as const;

export type TabKey = (typeof TABS)[number]['key'];

/** Notes is where a week starts, so the app opens there. */
export const DEFAULT_TAB: TabKey = 'notes';

export function isTabKey(value: unknown): value is TabKey {
  return TABS.some((tab) => tab.key === value);
}

/** Tabs already opened stay mounted (hidden), so a screen keeps its state between visits. */
export function withVisited(visited: readonly TabKey[], tab: TabKey): readonly TabKey[] {
  return visited.includes(tab) ? visited : [...visited, tab];
}
