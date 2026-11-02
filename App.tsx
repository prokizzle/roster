import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { APP_DISPLAY_NAME } from './src/config/app';

// Scaffold only (goodparts-20w). The anonymous sign-in and bind-session path lands in
// goodparts-tqm; the on-device pipeline module in goodparts-8kk.
export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        <StatusBar style="dark" />
        <View style={styles.center}>
          <Text style={styles.title}>{APP_DISPLAY_NAME}</Text>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F4EFE8' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '600', color: '#2B2622' },
});
