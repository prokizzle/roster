import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../navigation/colors';
import { EXTRACTION_COPY } from './copy';
import type { ExtractionState } from './extraction-runner';

export interface ExtractionStatusProps {
  state: ExtractionState;
  onRetry(): void;
}

/** A week too long to read fails the same way every time: no "Try again" (goodparts-kzmx). */
const RETRYABLE: Record<Extract<ExtractionState, { kind: 'failed' }>['reason'], boolean> = {
  blocked: true,
  model: true,
  error: true,
  tooLong: false,
};

const runningText = (state: Extract<ExtractionState, { kind: 'running' }>): string =>
  state.total > 1 ? EXTRACTION_COPY.progress(state.done, state.total) : EXTRACTION_COPY.running;

/** One line under the week while its notes are read, or when reading them failed (goodparts-vj8u). */
export function ExtractionStatus({ state, onRetry }: ExtractionStatusProps) {
  if (state.kind === 'idle') return null;
  if (state.kind === 'running') {
    return (
      <View style={styles.bar} accessibilityLiveRegion="polite">
        <ActivityIndicator color={colors.muted} />
        <Text style={styles.text}>{runningText(state)}</Text>
      </View>
    );
  }
  return (
    <View style={styles.bar} accessibilityLiveRegion="polite">
      <Text style={[styles.text, styles.failed]}>{EXTRACTION_COPY[state.reason]}</Text>
      {RETRYABLE[state.reason] ? (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
          <Text style={styles.retryLabel}>{EXTRACTION_COPY.tryAgain}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.rule,
  },
  text: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.muted },
  failed: { color: colors.ink },
  retry: { minHeight: 44, paddingHorizontal: 4, justifyContent: 'center' },
  retryLabel: { fontSize: 15, color: colors.accent },
});
