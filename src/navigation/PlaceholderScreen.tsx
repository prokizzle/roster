import { StyleSheet, Text, View } from 'react-native';
import { NAVIGATION_COPY } from '../copy';
import { colors } from './colors';

/**
 * Holds a tab's place until its screen lands: Notes (goodparts-4h8f), Roster (goodparts-xc4g),
 * Settings (goodparts-5uod). Internal TestFlight builds only; replaced before the store build.
 */
export function PlaceholderScreen({ title }: { title: string }) {
  return (
    <View style={styles.center}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.body}>{NAVIGATION_COPY.notBuilt}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  title: { fontSize: 22, fontWeight: '600', color: colors.ink },
  body: { fontSize: 16, color: colors.muted },
});
