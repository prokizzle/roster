import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors } from '../navigation/colors';
import { SETTINGS } from '../onboarding/copy';
import { LinkButton, PrimaryButton } from '../ui/buttons';
import { alertConfirmDelete, type ConfirmDelete } from './confirm';

export interface SettingsScreenProps {
  onOpenSample(): void;
  /** Erases the store and the onboarding flag; the app starts over at the welcome screen. */
  onDeleteEverything(): Promise<void>;
  confirm?: ConfirmDelete;
}

/**
 * Settings, minimal for now (goodparts-fzhh; goodparts-5uod adds the rest): the sample week, and
 * "Delete everything", which the disclosure promises.
 */
export function SettingsScreen({ onOpenSample, onDeleteEverything, confirm = alertConfirmDelete }: SettingsScreenProps) {
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  const remove = useCallback(async () => {
    if (!(await confirm())) return;
    setDeleting(true);
    setFailed(false);
    try {
      await onDeleteEverything();
    } catch {
      setFailed(true);
      setDeleting(false);
    }
  }, [confirm, onDeleteEverything]);

  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>
        {SETTINGS.title}
      </Text>
      <View style={styles.group}>
        <LinkButton label={SETTINGS.sample} onPress={onOpenSample} />
      </View>
      <View style={styles.group}>
        {deleting ? (
          <ActivityIndicator accessibilityRole="progressbar" color={colors.accent} />
        ) : (
          <PrimaryButton label={SETTINGS.deleteAll} onPress={remove} destructive />
        )}
        {failed ? (
          <Text role="alert" style={styles.error}>
            {SETTINGS.deleteFailed}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: 24, gap: 24, backgroundColor: colors.paper },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', color: colors.ink },
  group: { gap: 8, alignItems: 'stretch' },
  error: { color: colors.accent, fontSize: 15 },
});
