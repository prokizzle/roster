import { useCallback } from 'react';
import { ActivityIndicator, Share, StyleSheet, View } from 'react-native';
import { availability, quotaUsage, respond } from '../../modules/foundation-models/src';
import { isSampleWeekEnabled } from '../config/sample-week';
import { useActiveTab } from '../navigation/AppShell';
import { colors } from '../navigation/colors';
import { useWeekNoteCount } from '../notes/useWeekNoteCount';
import { ModelUnavailableView } from '../onboarding/ModelUnavailableView';
import type { ModelAvailabilityStatus } from '../onboarding/useModelAvailability';
import { loadSeedPack } from '../seed';
import { openAppStore } from '../store/app-store';
import { EpisodeView } from './EpisodeView';
import { localIsoDate, seedSampleWeek } from './sample-week';
import { useWeeklyEpisode, type WeeklyEpisodeRunner } from './useWeeklyEpisode';
import { weeklyEpisode } from './weekly-episode';

/** The app's one store connection, shared with Notes and "Delete everything" (src/store/app-store.ts). */
const openStore = openAppStore;

/** The real model behind the episode: on-device, upgraded to PCC when entitled and under quota. */
const run: WeeklyEpisodeRunner = (store, weekStartsOn, onProgress) =>
  weeklyEpisode(store, weekStartsOn, { pack: loadSeedPack(), respond, availability, quotaUsage, onProgress });

/**
 * Only the `testflight` EAS profile sets this (eas.json); Expo inlines it at bundle time, so the
 * read has to be this literal. Production and preview bundles get undefined and never show the
 * QA "Write a sample week" action or the diagnostics line; every build has the read-only sample
 * week (src/sample/).
 */
const sampleWeek = isSampleWeekEnabled(process.env.EXPO_PUBLIC_ROSTER_SAMPLE_WEEK);

export interface EpisodeScreenProps {
  model: ModelAvailabilityStatus;
  onOpenSample(): void;
  onOpenSettings(): void;
}

/**
 * The Episode tab. Without Apple Intelligence it shows "Episodes need Apple Intelligence"
 * (goodparts-fzhh) instead of trying to write; the paywall (goodparts-dsvh) takes this slot's
 * order: fallback, then paywall, then the episode.
 */
export function EpisodeScreen({ model, onOpenSample, onOpenSettings }: EpisodeScreenProps) {
  if (model === 'checking') {
    return (
      <View style={styles.center}>
        <ActivityIndicator accessibilityRole="progressbar" size="large" color={colors.ink} />
      </View>
    );
  }
  if (model === 'unavailable') return <UnavailableWithCount onOpenSettings={onOpenSettings} onOpenSample={onOpenSample} />;
  return <WeeklyEpisodeContainer />;
}

const today = () => localIsoDate();

/** The fallback with this week's note count, recounted whenever the Episode tab comes on screen. */
function UnavailableWithCount({ onOpenSample, onOpenSettings }: Omit<EpisodeScreenProps, 'model'>) {
  const tab = useActiveTab();
  // Outside the shell (tests, a future gate) there is no tab to wait for.
  const noteCount = useWeekNoteCount(openStore, today, tab === null || tab === 'episode');
  return <ModelUnavailableView onOpenSettings={onOpenSettings} onOpenSample={onOpenSample} noteCount={noteCount} />;
}

/** Container: the latest week's episode, written on open when the nightly job has not. */
function WeeklyEpisodeContainer() {
  const { state, retry, writeSample } = useWeeklyEpisode({ openStore, run, seedSample: sampleWeek ? (store) => seedSampleWeek(store) : undefined });
  const share = useCallback((text: string) => {
    Share.share({ message: text }).catch(() => undefined);
  }, []);
  return <EpisodeView state={state} onRetry={retry} onShare={share} onWriteSample={writeSample} diagnostics={sampleWeek} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paper },
});
