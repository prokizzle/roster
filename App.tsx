import React from 'react';
import { StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Root, type RootDeps, type ShellActions } from './src/app/Root';
import { EpisodeScreen } from './src/episode/EpisodeScreen';
import { AppShell, type TabScreens } from './src/navigation/AppShell';
import { colors } from './src/navigation/colors';
import { PlaceholderScreen } from './src/navigation/PlaceholderScreen';
import { NotesScreen } from './src/notes/NotesScreen';
import { initSentry } from './src/observability/sentry';
import { onDeviceProbe, openSystemSettings } from './src/onboarding';
import { prefsStorage } from './src/onboarding/prefs-storage';
import { SettingsScreen } from './src/settings/SettingsScreen';
import { appStore } from './src/store/app-store';

// Error monitoring (goodparts-3gt.3): off unless the build carries EXPO_PUBLIC_SENTRY_DSN. Every
// event and breadcrumb is rebuilt from an allowlist first (src/observability/scrub.ts).
initSentry();

const deps: RootDeps = { prefs: prefsStorage(), probe: onDeviceProbe, store: appStore, openSettings: openSystemSettings };

// The four sections (goodparts-n4lq). Notes is typed or keyboard-dictated (goodparts-4h8f). Roster
// is a placeholder until goodparts-xc4g; Settings is minimal until goodparts-5uod; the paywall
// (goodparts-dsvh) wraps the episode. v1 has no sign-in (decision 007).
const screensFor = (actions: ShellActions): TabScreens => ({
  notes: () => <NotesScreen />,
  roster: () => <PlaceholderScreen title="Roster" />,
  episode: () => <EpisodeScreen model={actions.model} onOpenSample={actions.openSample} onOpenSettings={actions.openSettings} />,
  settings: () => <SettingsScreen onOpenSample={actions.openSample} onDeleteEverything={actions.deleteEverything} />,
});

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        <StatusBar style="dark" />
        <Root deps={deps} renderShell={(actions) => <AppShell screens={screensFor(actions)} />} />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
});
