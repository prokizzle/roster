import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../navigation/colors';
import { PAYWALL_COPY, type Plan, planLabel, primaryLabel } from '../copy';
import type { PaywallLink } from './links';
import type { OfferingsState, PaywallBusy, PaywallNotice } from './usePaywall';

export interface PaywallViewProps {
  offerings: OfferingsState;
  selected: Plan;
  busy: PaywallBusy;
  notice: PaywallNotice | null;
  onSelect(plan: Plan): void;
  onPurchase(): void;
  onRestore(): void;
  onRetry(): void;
  onNotNow(): void;
  onOpenLink(link: PaywallLink): void;
}

const NOTICE_TEXT: Record<PaywallNotice, string> = {
  restored: PAYWALL_COPY.restored,
  nothingToRestore: PAYWALL_COPY.nothingToRestore,
  purchaseFailed: PAYWALL_COPY.purchaseFailed,
  purchasePending: PAYWALL_COPY.purchasePending,
  restoreFailed: PAYWALL_COPY.restoreFailed,
};

function PlanOption({ plan, priceString, trial, selected, onSelect }: { plan: Plan; priceString: string; trial: boolean; selected: boolean; onSelect(plan: Plan): void }) {
  const label = planLabel(plan, priceString, trial);
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={label} aria-checked={selected} onPress={() => onSelect(plan)} style={[styles.option, selected && styles.optionOn]}>
      <View style={[styles.dot, selected && styles.dotOn]} />
      <Text style={[styles.optionLabel, selected && styles.optionLabelOn]}>{label}</Text>
    </Pressable>
  );
}

function Plans({ offerings, selected, busy, onSelect, onPurchase, onRetry }: Pick<PaywallViewProps, 'offerings' | 'selected' | 'busy' | 'onSelect' | 'onPurchase' | 'onRetry'>) {
  if (offerings.status === 'loading') {
    return <ActivityIndicator accessibilityRole="progressbar" size="large" color={colors.ink} />;
  }
  if (offerings.status === 'error') {
    return (
      <View style={styles.block}>
        <Text style={styles.muted}>{PAYWALL_COPY.pricesUnavailable}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={PAYWALL_COPY.tryAgain} onPress={onRetry} style={styles.secondary}>
          <Text style={styles.secondaryLabel}>{PAYWALL_COPY.tryAgain}</Text>
        </Pressable>
      </View>
    );
  }
  const disabled = busy !== 'idle';
  return (
    <View style={styles.block}>
      <View accessibilityRole="radiogroup" style={styles.options}>
        <PlanOption plan="annual" priceString={offerings.packages.annual.product.priceString} trial={offerings.trial} selected={selected === 'annual'} onSelect={onSelect} />
        <PlanOption plan="monthly" priceString={offerings.packages.monthly.product.priceString} trial={offerings.trial} selected={selected === 'monthly'} onSelect={onSelect} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={primaryLabel(selected, offerings.trial)} disabled={disabled} onPress={onPurchase} style={[styles.primary, disabled && styles.dim]}>
        {busy === 'purchasing' ? <ActivityIndicator accessibilityRole="progressbar" color={colors.paper} /> : <Text style={styles.primaryLabel}>{primaryLabel(selected, offerings.trial)}</Text>}
      </Pressable>
    </View>
  );
}

/** Presentational: the Roster Episodes paywall. Restore Purchases is visible in every state. */
export function PaywallView(props: PaywallViewProps) {
  const { busy, notice, onRestore, onNotNow, onOpenLink } = props;
  const disabled = busy !== 'idle';
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>
        {PAYWALL_COPY.title}
      </Text>
      <Text style={styles.body}>{PAYWALL_COPY.body}</Text>
      <Plans {...props} />
      {notice ? (
        <Text role="status" aria-live="polite" style={styles.notice}>
          {NOTICE_TEXT[notice]}
        </Text>
      ) : null}
      {/* Disabled while busy: dismissing would unmount the controller mid-purchase and lose its notice. */}
      <Pressable accessibilityRole="button" accessibilityLabel={PAYWALL_COPY.notNow} disabled={disabled} onPress={onNotNow} style={[styles.secondary, disabled && styles.dim]}>
        <Text style={styles.secondaryLabel}>{PAYWALL_COPY.notNow}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={PAYWALL_COPY.restore} disabled={disabled} onPress={onRestore} style={styles.restore}>
        {busy === 'restoring' ? <ActivityIndicator accessibilityRole="progressbar" color={colors.ink} /> : <Text style={styles.restoreLabel}>{PAYWALL_COPY.restore}</Text>}
      </Pressable>
      <Text style={styles.legal}>{PAYWALL_COPY.legal}</Text>
      <View style={styles.links}>
        <Text accessibilityRole="link" onPress={() => onOpenLink('terms')} style={styles.link}>
          {PAYWALL_COPY.terms}
        </Text>
        <Text style={styles.legal}> · </Text>
        <Text accessibilityRole="link" onPress={() => onOpenLink('privacy')} style={styles.link}>
          {PAYWALL_COPY.privacy}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 24, gap: 16 },
  block: { gap: 12 },
  title: { fontSize: 26, fontWeight: '600', color: colors.ink },
  body: { fontSize: 17, lineHeight: 26, color: colors.ink },
  muted: { fontSize: 15, lineHeight: 22, color: colors.muted },
  options: { gap: 10 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.rule },
  optionOn: { borderColor: colors.accent, backgroundColor: '#FBF6F0' },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.rule },
  dotOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  optionLabel: { flex: 1, fontSize: 16, color: colors.ink },
  optionLabelOn: { fontWeight: '600' },
  primary: { alignItems: 'center', backgroundColor: colors.accent, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 10 },
  primaryLabel: { color: colors.paper, fontSize: 16, fontWeight: '600' },
  dim: { opacity: 0.6 },
  secondary: { alignSelf: 'flex-start', paddingVertical: 10, paddingHorizontal: 4 },
  secondaryLabel: { fontSize: 16, color: colors.ink, fontWeight: '600' },
  restore: { alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 4, minHeight: 32, justifyContent: 'center' },
  restoreLabel: { fontSize: 15, color: colors.accent, textDecorationLine: 'underline' },
  notice: { fontSize: 15, lineHeight: 22, color: colors.ink },
  legal: { fontSize: 13, lineHeight: 18, color: colors.muted },
  links: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  link: { fontSize: 13, lineHeight: 18, color: colors.accent, textDecorationLine: 'underline' },
});
