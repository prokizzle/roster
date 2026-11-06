import { Pressable, StyleSheet, Text } from 'react-native';
import { colors } from '../navigation/colors';

/** The app's two button weights: a filled action, and a quiet text link beside it. */
export function PrimaryButton({ label, onPress, destructive }: { label: string; onPress(): void; destructive?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.primary, destructive && styles.destructive, pressed && styles.pressed]}
    >
      <Text style={styles.primaryLabel}>{label}</Text>
    </Pressable>
  );
}

export function LinkButton({ label, onPress }: { label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Text style={styles.linkLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  primary: { backgroundColor: colors.ink, borderRadius: 999, paddingVertical: 14, paddingHorizontal: 28, alignItems: 'center', minHeight: 48 },
  destructive: { backgroundColor: colors.accent },
  primaryLabel: { color: colors.paper, fontSize: 17, fontWeight: '600' },
  link: { paddingVertical: 12, alignItems: 'center', minHeight: 44 },
  linkLabel: { color: colors.accent, fontSize: 16, fontWeight: '500' },
  pressed: { opacity: 0.7 },
});
