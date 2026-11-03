import React from 'react';
import { StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { EpisodeScreen } from './src/episode/EpisodeScreen';

// The weekly episode is the app's first screen (goodparts-0pp). Sign-in (goodparts-tqm) and the
// paywall around the episode (goodparts-22y) wrap it when they land.
export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        <StatusBar style="dark" />
        <EpisodeScreen />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F4EFE8' },
});
