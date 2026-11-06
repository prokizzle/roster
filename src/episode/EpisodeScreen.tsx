import { useCallback } from 'react';
import { Share } from 'react-native';
import { availability, quotaUsage, respond } from '../../modules/foundation-models/src';
import { isSampleWeekEnabled } from '../config/sample-week';
import { loadSeedPack } from '../seed';
import { openAppStore } from '../store/app-store';
import { EpisodeView } from './EpisodeView';
import { seedSampleWeek } from './sample-week';
import { useWeeklyEpisode, type WeeklyEpisodeRunner } from './useWeeklyEpisode';
import { weeklyEpisode } from './weekly-episode';

/** The app's one store connection, shared with Notes (src/store/app-store.ts). */
const openStore = openAppStore;

/** The real model behind the episode: on-device, upgraded to PCC when entitled and under quota. */
const run: WeeklyEpisodeRunner = (store, weekStartsOn, onProgress) =>
  weeklyEpisode(store, weekStartsOn, { pack: loadSeedPack(), respond, availability, quotaUsage, onProgress });

/**
 * Only the `testflight` EAS profile sets this (eas.json); Expo inlines it at bundle time, so the
 * read has to be this literal. Production and preview bundles get undefined and never show the
 * sample-week action or the diagnostics line.
 */
const sampleWeek = isSampleWeekEnabled(process.env.EXPO_PUBLIC_ROSTER_SAMPLE_WEEK);

/** Container: the latest week's episode, written on open when the nightly job has not. */
export function EpisodeScreen() {
  const { state, retry, writeSample } = useWeeklyEpisode({ openStore, run, seedSample: sampleWeek ? (store) => seedSampleWeek(store) : undefined });
  const share = useCallback((text: string) => {
    Share.share({ message: text }).catch(() => undefined);
  }, []);
  return <EpisodeView state={state} onRetry={retry} onShare={share} onWriteSample={writeSample} diagnostics={sampleWeek} />;
}
