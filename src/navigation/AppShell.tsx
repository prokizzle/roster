import { createContext, type ReactElement, useCallback, useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TabBar } from './TabBar';
import { DEFAULT_TAB, TABS, type TabKey, withVisited } from './tabs';

/** The tab on screen; hidden tabs stay mounted, so a screen that shows live counts reads this. */
const ActiveTabContext = createContext<TabKey | null>(null);
export const useActiveTab = (): TabKey | null => useContext(ActiveTabContext);

export type TabScreens = Readonly<Record<TabKey, () => ReactElement>>;

export interface AppShellProps {
  screens: TabScreens;
  initialTab?: TabKey;
}

/**
 * The app's frame (goodparts-n4lq): one section on screen, the tab bar below.
 * A screen mounts the first time its tab opens and stays mounted while hidden, so the episode is
 * not rewritten and a half-written note is not lost when the person switches tabs.
 */
export function AppShell({ screens, initialTab = DEFAULT_TAB }: AppShellProps) {
  const [active, setActive] = useState<TabKey>(initialTab);
  const [visited, setVisited] = useState<readonly TabKey[]>([initialTab]);

  const select = useCallback((tab: TabKey) => {
    setActive(tab);
    setVisited((current) => withVisited(current, tab));
  }, []);

  return (
    <View style={styles.root}>
      <ActiveTabContext.Provider value={active}>
      <View style={styles.content}>
        {TABS.filter(({ key }) => visited.includes(key)).map(({ key }) => (
          <View
            key={key}
            testID={`tab-panel-${key}`}
            aria-hidden={key !== active}
            style={[styles.panel, key !== active && styles.hidden]}
          >
            {screens[key]()}
          </View>
        ))}
      </View>
      </ActiveTabContext.Provider>
      <TabBar active={active} onSelect={select} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
  panel: { flex: 1 },
  hidden: { display: 'none' },
});
