import React from 'react';
import { StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { scheduleNightlyTask, subscribeNightlyTask } from './modules/foundation-models/src';
import { Root, type RootDeps, type ShellActions } from './src/app/Root';
import { appExtraction } from './src/extract/app-extraction';
import { ExtractionOnOpen } from './src/extract/ExtractionOnOpen';
import { startNightlyExtraction } from './src/extract/nightly-extraction';
import { AppShell, type TabScreens } from './src/navigation/AppShell';
import { colors } from './src/navigation/colors';
import { NotesScreen } from './src/notes/NotesScreen';
import { initSentry, reportError } from './src/observability/sentry';
import { onDeviceProbe, openSystemSettings } from './src/onboarding';
import { prefsStorage } from './src/onboarding/prefs-storage';
import { isFreeEpisodesEnabled } from './src/config/free-episodes';
import { EpisodeGate } from './src/paywall/EpisodeGate';
import { configurePurchases } from './src/purchases/configure';
import { RosterScreen } from './src/roster/RosterScreen';
import { SettingsScreen } from './src/settings/SettingsScreen';
import { appStore } from './src/store/app-store';

// Error monitoring (goodparts-3gt.3): off unless the build carries EXPO_PUBLIC_SENTRY_DSN. Every
// event and breadcrumb is rebuilt from an allowlist first (src/observability/scrub.ts).
initSentry();

// The sideload build (goodparts-oak6, decision 012) sets EXPO_PUBLIC_ROSTER_FREE_EPISODES=1: the
// episode is free and RevenueCat is never configured. Read literally, so Expo inlines it.
const episodesFree = isFreeEpisodesEnabled(process.env.EXPO_PUBLIC_ROSTER_FREE_EPISODES);

// RevenueCat (goodparts-dsvh, decision 003): configured once at start with the public key alone, so
// RevenueCat's anonymous id for this install is the app user id. Without EXPO_PUBLIC_RC_IOS_KEY
// this is false and the episode stays locked.
const purchasesConfigured = episodesFree ? false : configurePurchases();

// Extraction (goodparts-vj8u): the nightly BGProcessingTask runs the same path a note save does.
startNightlyExtraction(appExtraction, {
  subscribe: subscribeNightlyTask,
  schedule: () => scheduleNightlyTask(),
  reportError: (error) => reportError(error, 'nightly'),
});

const deps: RootDeps = { prefs: prefsStorage(), probe: onDeviceProbe, store: appStore, openSettings: openSystemSettings };

// The four sections (goodparts-n4lq). Notes is typed or keyboard-dictated (goodparts-4h8f). Roster
// lists people by nickname, with rename and the pick (goodparts-xc4g); Settings is minimal until
// goodparts-5uod. EpisodeGate (goodparts-dsvh) orders the Episode tab: the Apple Intelligence
// fallback, then the paywall, then the episode. v1 has no sign-in (decision 007).
const screensFor = (actions: ShellActions): TabScreens => ({
  notes: () => <NotesScreen />,
  roster: () => <RosterScreen />,
  episode: () => <EpisodeGate episodesFree={episodesFree} purchasesConfigured={purchasesConfigured} model={actions.model} onOpenSample={actions.openSample} onOpenSettings={actions.openSettings} />,
  settings: () => <SettingsScreen episodesFree={episodesFree} purchasesConfigured={purchasesConfigured} onOpenSample={actions.openSample} onDeleteEverything={actions.deleteEverything} />,
});

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        <StatusBar style="dark" />
        <Root deps={deps} renderShell={(actions) => (
            <>
              <ExtractionOnOpen runner={appExtraction} />
              <AppShell screens={screensFor(actions)} />
            </>
          )} />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
});
