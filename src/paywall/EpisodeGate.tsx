import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { EpisodeScreen, EpisodeUnavailable } from '../episode/EpisodeScreen';
import { colors } from '../navigation/colors';
import type { ModelAvailabilityStatus } from '../onboarding/useModelAvailability';
import { useEpisodesEntitlement } from '../purchases/useEpisodesEntitlement';
import { PAYWALL_COPY } from '../copy';
import { PAYWALL_LINKS, type PaywallLink } from './links';
import { PaywallView } from './PaywallView';
import { usePaywall } from './usePaywall';

export interface EpisodeGateProps {
  /** The result of `configurePurchases()`; false means no SDK key, so the episode stays locked. */
  purchasesConfigured: boolean;
  /**
   * The sideload build (goodparts-oak6, decision 012): the episode is free, RevenueCat is never
   * asked, and the paywall and Restore never render. Store builds leave it off.
   */
  episodesFree?: boolean;
  /** The root's one Apple Intelligence check (goodparts-fzhh, `Root`); never a second `useModelAvailability`. */
  model: ModelAvailabilityStatus;
  onOpenSample(): void;
  onOpenSettings(): void;
}

/** After "Not now": the free line and one button back to the paywall, both from the approved copy. */
function LockedNote({ onOpen }: { onOpen(): void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.body}>{PAYWALL_COPY.body}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={PAYWALL_COPY.title} onPress={onOpen} style={styles.button}>
        <Text style={styles.buttonLabel}>{PAYWALL_COPY.title}</Text>
      </Pressable>
    </View>
  );
}

function Paywall({ configured, onNotNow }: { configured: boolean; onNotNow(): void }) {
  const paywall = usePaywall(configured);
  const openLink = useCallback((link: PaywallLink) => {
    Linking.openURL(PAYWALL_LINKS[link]).catch(() => undefined);
  }, []);
  return (
    <PaywallView
      offerings={paywall.offerings}
      selected={paywall.selected}
      busy={paywall.busy}
      notice={paywall.notice}
      onSelect={paywall.select}
      onPurchase={paywall.purchase}
      onRestore={paywall.restore}
      onRetry={paywall.retry}
      onNotNow={onNotNow}
      onOpenLink={openLink}
    />
  );
}

/**
 * The Episode tab (goodparts-dsvh), in this order: a device without Apple Intelligence sees that
 * fallback and never a paywall for something that cannot run (goodparts-fzhh); then the paywall
 * until the `episodes` entitlement is active; then the episode. The roster, nicknames and share
 * text are free elsewhere (decision 003). With `episodesFree` the paywall step is skipped.
 */
export function EpisodeGate({ purchasesConfigured, episodesFree = false, model, onOpenSample, onOpenSettings }: EpisodeGateProps) {
  // Free episodes never read RevenueCat, even when a key reached the build by mistake.
  const entitlement = useEpisodesEntitlement(purchasesConfigured && !episodesFree);
  const [dismissed, setDismissed] = useState(false);
  const notNow = useCallback(() => setDismissed(true), []);
  const reopen = useCallback(() => setDismissed(false), []);

  // The fallback never waits on RevenueCat: a phone without Apple Intelligence has nothing to buy.
  if (model === 'unavailable') return <EpisodeUnavailable onOpenSample={onOpenSample} onOpenSettings={onOpenSettings} />;
  if (model === 'checking' || entitlement.status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator accessibilityRole="progressbar" size="large" color={colors.ink} />
      </View>
    );
  }
  if (episodesFree || entitlement.entitled) return <EpisodeScreen />;
  if (dismissed) return <LockedNote onOpen={reopen} />;
  return <Paywall configured={purchasesConfigured} onNotNow={notNow} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  body: { fontSize: 17, lineHeight: 26, color: colors.ink },
  button: { alignSelf: 'flex-start', backgroundColor: colors.accent, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10 },
  buttonLabel: { color: colors.paper, fontSize: 16, fontWeight: '600' },
});
