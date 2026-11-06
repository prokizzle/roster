import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../navigation/colors';
import { LinkButton, PrimaryButton } from '../ui/buttons';
import { DISCLOSURE, READY, WELCOME } from '../copy';
import { ModelUnavailableView } from './ModelUnavailableView';
import type { ModelAvailabilityStatus } from './useModelAvailability';

export type OnboardingStep = 'welcome' | 'disclosure' | 'ready';

export interface OnboardingFlowProps {
  model: ModelAvailabilityStatus;
  /** Marks onboarding seen and opens the app on the Notes tab. */
  onFinish(): void;
  onOpenSample(): void;
  onOpenSettings(): void;
  initialStep?: OnboardingStep;
}

/**
 * First run (goodparts-fzhh): welcome, the data disclosure (shown once), then "You're all set" or,
 * without Apple Intelligence, "Episodes need Apple Intelligence" with a way in all the same.
 * Every step scrolls, so its actions stay reachable at the largest Dynamic Type sizes.
 */
export function OnboardingFlow({ model, onFinish, onOpenSample, onOpenSettings, initialStep = 'welcome' }: OnboardingFlowProps) {
  const [step, setStep] = useState<OnboardingStep>(initialStep);

  if (step === 'welcome') {
    return (
      <ScrollView style={styles.fill} contentContainerStyle={styles.scroll}>
        <Text accessibilityRole="header" style={styles.hero}>
          {WELCOME.title}
        </Text>
        <Text style={styles.body}>{WELCOME.body}</Text>
        <View style={styles.actions}>
          <PrimaryButton label={WELCOME.next} onPress={() => setStep('disclosure')} />
        </View>
      </ScrollView>
    );
  }

  if (step === 'disclosure') {
    return (
      <ScrollView contentContainerStyle={styles.scroll} style={styles.fill}>
        <Text accessibilityRole="header" style={styles.title}>
          {DISCLOSURE.title}
        </Text>
        <View role="list" style={styles.list}>
          {DISCLOSURE.bullets.map((line) => (
            <View role="listitem" key={line} style={styles.item}>
              <View style={styles.mark} />
              <Text style={styles.itemText}>{line}</Text>
            </View>
          ))}
        </View>
        <View style={styles.actions}>
          <PrimaryButton label={DISCLOSURE.done} onPress={() => setStep('ready')} />
        </View>
      </ScrollView>
    );
  }

  if (model === 'checking') {
    return (
      <View style={[styles.page, styles.center]}>
        <ActivityIndicator accessibilityRole="progressbar" size="large" color={colors.ink} />
      </View>
    );
  }

  if (model === 'unavailable') {
    return <ModelUnavailableView onOpenSettings={onOpenSettings} onOpenSample={onOpenSample} onFirstNote={onFinish} />;
  }

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.scroll}>
      <Text accessibilityRole="header" style={styles.hero}>
        {READY.title}
      </Text>
      <View style={styles.actions}>
        <PrimaryButton label={READY.firstNote} onPress={onFinish} />
        <LinkButton label={READY.sample} onPress={onOpenSample} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.paper },
  page: { flex: 1, justifyContent: 'center', padding: 28, gap: 16, backgroundColor: colors.paper },
  center: { alignItems: 'center' },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 28, gap: 20 },
  hero: { fontSize: 34, lineHeight: 40, fontWeight: '700', color: colors.ink },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', color: colors.ink },
  body: { fontSize: 18, lineHeight: 26, color: colors.ink },
  list: { gap: 14 },
  item: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  mark: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 9 },
  itemText: { flex: 1, fontSize: 16, lineHeight: 23, color: colors.ink },
  actions: { marginTop: 16, gap: 4 },
});
