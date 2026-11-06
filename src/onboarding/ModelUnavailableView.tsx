import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../navigation/colors';
import { LinkButton, PrimaryButton } from '../ui/buttons';
import { MODEL_UNAVAILABLE, noteCountRecap, READY } from '../copy';

export interface ModelUnavailableViewProps {
  onOpenSettings(): void;
  onOpenSample(): void;
  /** Onboarding only: the way into the app, so "You can still write notes" holds. */
  onFirstNote?(): void;
  /** The week's notes so far; the recap line shows only when it is known. */
  noteCount?: number;
}

/**
 * "Episodes need Apple Intelligence" (goodparts-fzhh, screen 3b): shown in onboarding and on the
 * Episode tab whenever the on-device model is unavailable. Never an error: it says what still
 * works and offers the sample week.
 */
export function ModelUnavailableView({ onOpenSettings, onOpenSample, onFirstNote, noteCount }: ModelUnavailableViewProps) {
  return (
    // Scrolls, so the actions stay reachable at the largest Dynamic Type sizes.
    <ScrollView style={styles.fill} contentContainerStyle={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>
        {MODEL_UNAVAILABLE.title}
      </Text>
      <Text style={styles.body}>{MODEL_UNAVAILABLE.body}</Text>
      {noteCount === undefined ? null : <Text style={styles.recap}>{noteCountRecap(noteCount)}</Text>}
      <View style={styles.actions}>
        {onFirstNote ? <PrimaryButton label={READY.firstNote} onPress={onFirstNote} /> : null}
        {onFirstNote ? (
          <LinkButton label={MODEL_UNAVAILABLE.openSettings} onPress={onOpenSettings} />
        ) : (
          <PrimaryButton label={MODEL_UNAVAILABLE.openSettings} onPress={onOpenSettings} />
        )}
        <LinkButton label={MODEL_UNAVAILABLE.sample} onPress={onOpenSample} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.paper },
  page: { flexGrow: 1, justifyContent: 'center', padding: 28, gap: 16 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', color: colors.ink },
  body: { fontSize: 17, lineHeight: 25, color: colors.ink },
  recap: { fontSize: 15, lineHeight: 22, color: colors.muted, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule, paddingTop: 12 },
  actions: { marginTop: 12, gap: 4 },
});
