import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../navigation/colors';
import { SAMPLE } from '../onboarding/copy';
import { type SampleContent, sampleContent } from './sample-content';

export interface SampleWeekViewProps {
  onClose(): void;
  /** Tests pass their own; the app builds it in memory from the bundled sample. */
  content?: SampleContent;
}

/**
 * The sample week (goodparts-fzhh): a made-up cast and its episode, read-only, under a banner that
 * never scrolls away. Nothing here comes from or goes to the person's store.
 */
export function SampleWeekView({ onClose, content }: SampleWeekViewProps) {
  const sample = useMemo(() => content ?? sampleContent(), [content]);
  const { title, text } = sample.episode;
  // The rendered episode opens with its title, as a shared one does; the heading already shows it.
  const body = text.startsWith(`${title}\n`) ? text.slice(title.length).trimStart() : text;
  return (
    <View style={styles.root}>
      <View style={styles.banner}>
        <Text style={styles.bannerText}>{SAMPLE.banner}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={SAMPLE.close} onPress={onClose} hitSlop={8} style={styles.close}>
          <Text style={styles.closeLabel}>{SAMPLE.close}</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <Text style={styles.episode}>{body}</Text>
        <Text accessibilityRole="header" style={styles.section}>
          {SAMPLE.cast}
        </Text>
        <View role="list" style={styles.cast}>
          {sample.people.map((p) => (
            <View role="listitem" key={p.nickname} style={styles.person}>
              <Text style={styles.nickname}>{p.nickname}</Text>
              <Text style={styles.kind}>{SAMPLE.kinds[p.kind]}</Text>
              {p.traits.length > 0 ? <Text style={styles.traits}>{p.traits.join(' · ')}</Text> : null}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: colors.ink },
  bannerText: { flex: 1, color: colors.paper, fontSize: 14, fontWeight: '600' },
  close: { minHeight: 44, justifyContent: 'center' },
  closeLabel: { color: colors.paper, fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  scroll: { padding: 24, gap: 14 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', color: colors.ink },
  episode: { fontSize: 18, lineHeight: 28, color: colors.ink },
  section: { marginTop: 16, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', color: colors.muted, fontWeight: '600' },
  cast: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule },
  person: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.rule, gap: 2 },
  nickname: { fontSize: 17, fontWeight: '600', color: colors.ink },
  kind: { fontSize: 14, color: colors.accent },
  traits: { fontSize: 14, color: colors.muted },
});
