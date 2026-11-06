import { type ReactElement, useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors } from '../navigation/colors';
import { OnboardingFlow } from '../onboarding/OnboardingFlow';
import { clearOnboarding, hasSeenOnboarding, markOnboardingSeen, type PrefsStorage } from '../onboarding/prefs';
import { type AvailabilityProbe, type ModelAvailabilityStatus, useModelAvailability } from '../onboarding/useModelAvailability';
import { SampleWeekView } from '../sample/SampleWeekView';
import type { SharedStore } from '../store/shared-store';

export interface RootDeps {
  prefs: PrefsStorage;
  probe: AvailabilityProbe;
  store: SharedStore;
  openSettings(): void;
}

/** What the tabs need from the root: one model check, the sample week and the reset. */
export interface ShellActions {
  model: ModelAvailabilityStatus;
  openSample(): void;
  openSettings(): void;
  deleteEverything(): Promise<void>;
}

export interface RootProps {
  deps: RootDeps;
  renderShell(actions: ShellActions): ReactElement;
}

type Phase = 'loading' | 'onboarding' | 'app';

/**
 * The app's root (goodparts-fzhh): onboarding on first run, the tabs after it, and the sample week
 * over either. "Delete everything" wipes the store, clears the onboarding flag and returns to the
 * welcome screen; the tabs unmount, so no screen keeps a handle to the deleted store.
 */
export function Root({ deps, renderShell }: RootProps) {
  const { prefs, probe, store, openSettings } = deps;
  const model = useModelAvailability(probe);
  const [phase, setPhase] = useState<Phase>('loading');
  const [sampleOpen, setSampleOpen] = useState(false);

  useEffect(() => {
    let live = true;
    // An unreadable prefs file shows onboarding again: repeating it is harmless, skipping the
    // disclosure is not.
    hasSeenOnboarding(prefs)
      .catch(() => false)
      .then((seen) => {
        if (live) setPhase(seen ? 'app' : 'onboarding');
      });
    return () => {
      live = false;
    };
  }, [prefs]);

  const openSample = useCallback(() => setSampleOpen(true), []);
  const closeSample = useCallback(() => setSampleOpen(false), []);

  const finish = useCallback(() => {
    markOnboardingSeen(prefs).catch(() => undefined);
    setPhase('app');
  }, [prefs]);

  const deleteEverything = useCallback(async () => {
    await store.wipe();
    // The store is gone: leave the tabs now, whatever the flag does, so no screen shows what was
    // erased. A flag that will not clear only skips the welcome on the next cold start if the
    // person quits first; finishing onboarding writes it again either way.
    setPhase('onboarding');
    await clearOnboarding(prefs).catch(() => undefined);
  }, [prefs, store]);

  return (
    <View style={styles.root}>
      <View style={styles.root} aria-hidden={sampleOpen}>
      {phase === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator accessibilityRole="progressbar" color={colors.ink} />
        </View>
      ) : null}
      {phase === 'onboarding' ? (
        <OnboardingFlow model={model.status} onFinish={finish} onOpenSample={openSample} onOpenSettings={openSettings} />
      ) : null}
      {phase === 'app' ? (
        renderShell({ model: model.status, openSample, openSettings, deleteEverything })
      ) : null}
      </View>
      {sampleOpen ? (
        <View style={StyleSheet.absoluteFill}>
          <SampleWeekView onClose={closeSample} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
