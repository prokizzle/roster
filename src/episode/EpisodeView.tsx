import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { diagnosticsLine, type EpisodeState, progressLabel } from './episode-state';

export interface EpisodeViewProps {
  state: EpisodeState;
  onRetry(): void;
  onShare(text: string): void;
  /** TestFlight only (sample-week.ts): when given, a "Write a sample week" button is rendered. */
  onWriteSample?(): void;
  /** TestFlight only: show which model path ran, the fallback reason and the typed error. */
  diagnostics?: boolean;
}

function SampleButton({ onPress }: { onPress?: () => void }) {
  if (!onPress) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Write a sample week" onPress={onPress} style={[styles.button, styles.sampleButton]}>
      <Text style={styles.buttonLabel}>Write a sample week</Text>
    </Pressable>
  );
}

function Diagnostics({ state, show }: { state: EpisodeState; show?: boolean }) {
  if (!show) return null;
  const line = diagnosticsLine(state);
  return line === null ? null : <Text style={styles.diagnostics}>{line}</Text>;
}

/** Presentational: one week's episode, the progress while it is written, or why it is not here. */
export function EpisodeView({ state, onRetry, onShare, onWriteSample, diagnostics }: EpisodeViewProps) {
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
        <SampleButton onPress={onWriteSample} />
      </View>
    );
  }
  if (state.status === 'failed') {
    return (
      <View style={styles.center}>
        <Text style={styles.body}>{state.message}</Text>
        <Diagnostics state={state} show={diagnostics} />
        <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={onRetry} style={styles.button}>
          <Text style={styles.buttonLabel}>Try again</Text>
        </Pressable>
        <SampleButton onPress={onWriteSample} />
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
      <Diagnostics state={state} show={diagnostics} />
      <SampleButton onPress={onWriteSample} />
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
  sampleButton: { backgroundColor: colors.ink },
  diagnostics: { fontSize: 13, lineHeight: 18, color: colors.ink, opacity: 0.7, fontVariant: ['tabular-nums'] },
});
