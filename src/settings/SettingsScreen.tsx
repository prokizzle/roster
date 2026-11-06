import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appVersion } from '../config/version';
import { PAYWALL_COPY, SETTINGS, versionLine } from '../copy';
import { colors } from '../navigation/colors';
import type { RestoreResult } from '../purchases/restore';
import { LinkButton, PrimaryButton } from '../ui/buttons';
import { alertConfirmDelete, type ConfirmDelete } from './confirm';
import { SETTINGS_LINKS, type SettingsLink } from './links';
import { useRestore } from './useRestore';

export interface SettingsScreenProps {
  /** The result of `configurePurchases()`; false means Restore reads as the store not answering. */
  purchasesConfigured: boolean;
  /** The sideload build (goodparts-oak6, decision 012): episodes are free, so there is no Restore row. */
  episodesFree?: boolean;
  onOpenSample(): void;
  /** Erases the store and the onboarding flag; the app starts over at the welcome screen. */
  onDeleteEverything(): Promise<void>;
  confirm?: ConfirmDelete;
  openUrl?: (url: string) => void;
}

const RESTORE_TEXT: Record<RestoreResult, string> = {
  restored: PAYWALL_COPY.restored,
  nothingToRestore: PAYWALL_COPY.nothingToRestore,
  restoreFailed: PAYWALL_COPY.restoreFailed,
};

const openInBrowser = (url: string): void => {
  Linking.openURL(url).catch(() => undefined);
};

/** Restore Purchases, the paywall's flow and strings (goodparts-dsvh), and what it found. */
function RestoreRow({ configured }: { configured: boolean }) {
  const { restoring, result, restore } = useRestore(configured);
  return (
    <View style={styles.group}>
      {restoring ? <ActivityIndicator accessibilityRole="progressbar" color={colors.accent} /> : <LinkButton label={PAYWALL_COPY.restore} onPress={restore} />}
      {result ? (
        <Text role="status" aria-live="polite" style={styles.notice}>
          {RESTORE_TEXT[result]}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Settings (goodparts-fzhh, goodparts-5uod): the sample week, Restore Purchases, the privacy and
 * support pages, "Delete everything", which the disclosure promises, and the app's version.
 */
export function SettingsScreen({ purchasesConfigured, episodesFree = false, onOpenSample, onDeleteEverything, confirm = alertConfirmDelete, openUrl = openInBrowser }: SettingsScreenProps) {
  const [version] = useState(appVersion);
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

  // Scrolls, as the paywall does: at larger text sizes the rows run past the tab bar, and
  // "Delete everything", which the disclosure promises, must stay reachable.
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>
        {SETTINGS.title}
      </Text>
      <View style={styles.group}>
        <LinkButton label={SETTINGS.sample} onPress={onOpenSample} />
      </View>
      {episodesFree ? null : <RestoreRow configured={purchasesConfigured} />}
      <View style={styles.group}>
        {(['privacy', 'support'] as const satisfies readonly SettingsLink[]).map((link) => (
          <LinkButton key={link} label={SETTINGS[link]} onPress={() => openUrl(SETTINGS_LINKS[link])} />
        ))}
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
      {version ? <Text style={styles.version}>{versionLine(version)}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.paper },
  page: { padding: 24, gap: 24 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', color: colors.ink },
  group: { gap: 8, alignItems: 'stretch' },
  error: { color: colors.accent, fontSize: 15 },
  notice: { color: colors.ink, fontSize: 15, lineHeight: 22 },
  version: { color: colors.muted, fontSize: 13 },
});
