import { useCallback, useMemo } from 'react';
import { Share } from 'react-native';
import { availability, quotaUsage, respond } from '../../modules/foundation-models/src';
import { isSampleWeekEnabled } from '../config/sample-week';
import { appExtraction } from '../extract/app-extraction';
import { useExtractionState } from '../extract/useExtraction';
import { useActiveTab } from '../navigation/AppShell';
import { useWeekNoteCount } from '../notes/useWeekNoteCount';
import { ModelUnavailableView } from '../onboarding/ModelUnavailableView';
import { loadSeedPack } from '../seed';
import { openAppStore } from '../store/app-store';
import { EpisodeView } from './EpisodeView';
import { runVoiceEval } from './eval/voice-eval';
import { VoiceEvalPanel } from './eval/VoiceEvalPanel';
import { localIsoDate, seedSampleWeek } from './sample-week';
import { useRosterVersion } from '../roster/roster-changes';
import { useRefreshAfterExtraction } from './useRefreshAfterExtraction';
import { runStatus, useRetryWhenEmpty } from './useRetryWhenEmpty';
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
 * QA "Write a sample week" action, the diagnostics line or the voice eval panel (decision 010);
 * every build has the read-only sample week (src/sample/).
 */
const sampleWeek = isSampleWeekEnabled(process.env.EXPO_PUBLIC_ROSTER_SAMPLE_WEEK);

/** The twelve synthetic weeks through the on-device model on this phone (the eval never upgrades to PCC); the report is shared as text. */
const runEval = (onWeek: (done: number, total: number) => void) => runVoiceEval({ pack: loadSeedPack(), respond, onWeek });

export interface EpisodeUnavailableProps {
  onOpenSample(): void;
  onOpenSettings(): void;
}

/**
 * The Episode tab's content once `EpisodeGate` (goodparts-dsvh) has let it through: the gate shows
 * `EpisodeUnavailable` without Apple Intelligence (goodparts-fzhh), then the paywall, then this.
 */
export function EpisodeScreen() {
  return <WeeklyEpisodeContainer />;
}

const today = () => localIsoDate();

/** The Apple Intelligence fallback with this week's note count, recounted whenever the Episode tab comes on screen. */
export function EpisodeUnavailable({ onOpenSample, onOpenSettings }: EpisodeUnavailableProps) {
  const tab = useActiveTab();
  // Outside the shell (tests, a future gate) there is no tab to wait for.
  const noteCount = useWeekNoteCount(openStore, today, tab === null || tab === 'episode');
  return <ModelUnavailableView onOpenSettings={onOpenSettings} onOpenSample={onOpenSample} noteCount={noteCount} />;
}

/** Container: the latest week's episode, written on open when the nightly job has not. */
function WeeklyEpisodeContainer() {
  const { state, retry, writeSample } = useWeeklyEpisode({ openStore, run, seedSample: sampleWeek ? (store) => seedSampleWeek(store) : undefined });
  const tab = useActiveTab();
  const onScreen = tab === null || tab === 'episode';
  useRefreshAfterExtraction(useExtractionState(appExtraction).extractedRuns, onScreen, state.status === 'working', retry);
  // A rename or its undo can give an empty cast its first nickname (goodparts-5jwk).
  useRetryWhenEmpty(useRosterVersion(), onScreen, runStatus(state), retry);
  const share = useCallback((text: string) => {
    Share.share({ message: text }).catch(() => undefined);
  }, []);
  // Outside EpisodeView, so a running eval survives the view switching between its states.
  const footer = useMemo(() => (sampleWeek ? <VoiceEvalPanel run={runEval} share={share} /> : null), [share]);
  return <EpisodeView state={state} onRetry={retry} onShare={share} onWriteSample={writeSample} diagnostics={sampleWeek} footer={footer} />;
}

