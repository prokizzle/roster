import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from './colors';
import { TABS, type TabKey } from './tabs';

export interface TabBarProps {
  active: TabKey;
  onSelect(tab: TabKey): void;
}

/** Presentational: the bottom bar. One tab per section, the active one marked selected. */
export function TabBar({ active, onSelect }: TabBarProps) {
  return (
    <View accessibilityRole="tablist" style={styles.bar}>
      {TABS.map(({ key, label }) => {
        const selected = key === active;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            aria-selected={selected}
            onPress={() => onSelect(key)}
            style={styles.tab}
          >
            <Text style={[styles.label, selected && styles.selected]}>{label}</Text>
            <View style={[styles.marker, selected && styles.markerOn]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule, backgroundColor: colors.paper },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, gap: 4 },
  label: { fontSize: 13, color: colors.muted },
  selected: { color: colors.ink, fontWeight: '600' },
  marker: { width: 18, height: 2, borderRadius: 1, backgroundColor: 'transparent' },
  markerOn: { backgroundColor: colors.accent },
});
