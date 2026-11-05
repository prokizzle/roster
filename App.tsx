import React from 'react';
import { StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { EpisodeScreen } from './src/episode/EpisodeScreen';
import { AppShell, type TabScreens } from './src/navigation/AppShell';
import { PlaceholderScreen } from './src/navigation/PlaceholderScreen';
import { initSentry } from './src/observability/sentry';

// Error monitoring (goodparts-3gt.3): off unless the build carries EXPO_PUBLIC_SENTRY_DSN. Every
// event and breadcrumb is rebuilt from an allowlist first (src/observability/scrub.ts).
initSentry();

// The four sections (goodparts-n4lq). Notes, Roster and Settings are placeholders until
// goodparts-4h8f, goodparts-xc4g and goodparts-5uod land; the paywall (goodparts-dsvh) wraps the
// episode. v1 has no sign-in (decision 007).
const screens: TabScreens = {
  notes: () => <PlaceholderScreen title="Notes" />,
  roster: () => <PlaceholderScreen title="Roster" />,
  episode: () => <EpisodeScreen />,
  settings: () => <PlaceholderScreen title="Settings" />,
};

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        <StatusBar style="dark" />
        <AppShell screens={screens} />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F4EFE8' },
});
