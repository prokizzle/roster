import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { type EpisodeState, progressLabel } from './episode-state';

export interface EpisodeViewProps {
  state: EpisodeState;
  onRetry(): void;
  onShare(text: string): void;
}

/** Presentational: one week's episode, the progress while it is written, or why it is not here. */
export function EpisodeView({ state, onRetry, onShare }: EpisodeViewProps) {
  if (state.status === 'idle' || state.status === 'working') {
    const label = state.status === 'working' ? progressLabel(state.phase) : 'Opening your roster';
    return (
      <View style={styles.center}>
        <ActivityIndicator accessibilityRole="progressbar" size="large" color={colors.ink} />
        <Text style={styles.progress}>{label}</Text>
      </View>
    );
  }
  if (state.status === 'empty') {
    return (
      <View style={styles.center}>
        <Text style={styles.body}>No week to recap yet. Your first episode arrives after your first week of notes.</Text>
      </View>
    );
  }
  if (state.status === 'failed') {
    return (
      <View style={styles.center}>
        <Text style={styles.body}>{state.message}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={onRetry} style={styles.button}>
          <Text style={styles.buttonLabel}>Try again</Text>
        </Pressable>
      </View>
    );
  }
  const { episode } = state;
  const body = episode.text.startsWith(`${episode.title}\n`) ? episode.text.slice(episode.title.length).trimStart() : episode.text;
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>{episode.title}</Text>
      <Text style={styles.body}>{body}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Share this week" onPress={() => onShare(episode.text)} style={styles.button}>
        <Text style={styles.buttonLabel}>Share this week</Text>
      </Pressable>
    </ScrollView>
  );
}

const colors = { paper: '#F4EFE8', ink: '#2B2622', accent: '#8A3B2E' };

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  page: { padding: 24, gap: 16 },
  progress: { fontSize: 16, color: colors.ink, textAlign: 'center' },
  title: { fontSize: 26, fontWeight: '600', color: colors.ink },
  body: { fontSize: 17, lineHeight: 26, color: colors.ink },
  button: { alignSelf: 'flex-start', backgroundColor: colors.accent, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10 },
  buttonLabel: { color: colors.paper, fontSize: 16, fontWeight: '600' },
});
