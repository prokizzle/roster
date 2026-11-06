import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VOICE_EVAL_COPY } from '../../copy';
import { colors } from '../../navigation/colors';
import { formatVoiceEvalReport, type VoiceEvalReport } from './voice-eval';

export interface VoiceEvalPanelProps {
  /** Runs the twelve synthetic weeks through the real model; `onWeek` reports progress. */
  run(onWeek: (done: number, total: number) => void): Promise<VoiceEvalReport>;
  /** Opens the share sheet with the full report. */
  share(text: string): void;
}

type PanelState = { kind: 'idle' } | { kind: 'running'; done: number; total: number } | { kind: 'done'; report: VoiceEvalReport } | { kind: 'failed' };

/**
 * TestFlight only (goodparts-9yfm, decision 010): one button that runs the voice eval on this
 * phone and shows the refusal rate, with the full report a share sheet away. Rendered by the
 * Episode tab under the same build flag as "Write a sample week"; production never shows it.
 */
export function VoiceEvalPanel({ run, share }: VoiceEvalPanelProps) {
  const [state, setState] = useState<PanelState>({ kind: 'idle' });
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const start = useCallback(async () => {
    setState({ kind: 'running', done: 0, total: 0 });
    try {
      const report = await run((done, total) => {
        if (live.current) setState({ kind: 'running', done, total });
      });
      if (live.current) setState({ kind: 'done', report });
    } catch {
      if (live.current) setState({ kind: 'failed' });
    }
  }, [run]);

  const running = state.kind === 'running';
  return (
    <View style={styles.panel}>
      <Pressable accessibilityRole="button" accessibilityLabel={VOICE_EVAL_COPY.run} disabled={running} onPress={start} style={[styles.button, running && styles.dim]}>
        <Text style={styles.buttonLabel}>{VOICE_EVAL_COPY.run}</Text>
      </Pressable>
      {state.kind === 'running' && state.total > 0 ? (
        <Text role="status" aria-live="polite" style={styles.line}>
          {VOICE_EVAL_COPY.running(state.done, state.total)}
        </Text>
      ) : null}
      {state.kind === 'failed' ? (
        <Text role="alert" style={styles.line}>
          {VOICE_EVAL_COPY.failed}
        </Text>
      ) : null}
      {state.kind === 'done' ? (
        <>
          <Text style={styles.line}>{formatVoiceEvalReport(state.report).split('\n')[0]}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={VOICE_EVAL_COPY.share} onPress={() => share(formatVoiceEvalReport(state.report))} style={styles.button}>
            <Text style={styles.buttonLabel}>{VOICE_EVAL_COPY.share}</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 8, alignItems: 'flex-start' },
  button: { alignSelf: 'flex-start', backgroundColor: colors.ink, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10 },
  dim: { opacity: 0.5 },
  buttonLabel: { color: colors.paper, fontSize: 16, fontWeight: '600' },
  line: { fontSize: 13, lineHeight: 18, color: colors.ink, opacity: 0.7, fontVariant: ['tabular-nums'] },
});
