import { useCallback } from 'react';
import { Share } from 'react-native';
import { availability, quotaUsage, respond } from '../../modules/foundation-models/src';
import { loadSeedPack } from '../seed';
import { openLocalStore } from '../store/local-store';
import { EpisodeView } from './EpisodeView';
import { memoOpen } from './store-handle';
import { useWeeklyEpisode, type WeeklyEpisodeRunner } from './useWeeklyEpisode';
import { weeklyEpisode } from './weekly-episode';

/** One store connection for the app's life; the protected directory is checked on first open. */
const openStore = memoOpen(openLocalStore);

/** The real model behind the episode: on-device, upgraded to PCC when entitled and under quota. */
const run: WeeklyEpisodeRunner = (store, weekStartsOn, onProgress) =>
  weeklyEpisode(store, weekStartsOn, { pack: loadSeedPack(), respond, availability, quotaUsage, onProgress });

/** Container: the latest week's episode, written on open when the nightly job has not. */
export function EpisodeScreen() {
  const { state, retry } = useWeeklyEpisode({ openStore, run });
  const share = useCallback((text: string) => {
    Share.share({ message: text }).catch(() => undefined);
  }, []);
  return <EpisodeView state={state} onRetry={retry} onShare={share} />;
}
