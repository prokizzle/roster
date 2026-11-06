import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '../navigation/colors';
import { scrubStoredNames, shownNickname } from '../episode/names';
import { NICKNAME_MAX_CHARS, type HistoryEntry } from '../store/people';
import type { StoredPerson } from '../store/roster-store';
import { ROSTER, weekOf } from '../copy';
import { displayName } from './sections';
import type { RosterActionResult } from './useRoster';

export interface PersonDetailProps {
  person: StoredPerson;
  /** Everyone in the store: receipts and traits are stored text and can carry a first name. */
  people: readonly StoredPerson[];
  busy: boolean;
  onBack(): void;
  onRename(nickname: string): Promise<RosterActionResult>;
  onPick(): void;
  onUnpick(): void;
  loadHistory(): Promise<HistoryEntry[] | null>;
}

export function TextButton({ label, onPress, disabled }: { label: string; onPress(): void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={[styles.textButton, disabled && styles.disabled]}
    >
      <Text style={styles.textButtonLabel}>{label}</Text>
    </Pressable>
  );
}

/**
 * One person (goodparts-xc4g): their nickname, kind, traits and everything written about them,
 * newest week first. Rename edits the nickname in place; a refused one keeps the draft and shows
 * why. Pick and undo pick apply to roster people only. No counts, streaks or scores. Receipts and
 * traits are stored model text, so every stored first name in them is replaced by that person's
 * nickname (or "someone") before it is shown; the stored text is left as it is.
 */
export function PersonDetail({ person, people, busy, onBack, onRename, onPick, onUnpick, loadHistory }: PersonDetailProps) {
  const [history, setHistory] = useState<HistoryEntry[] | null | 'loading'>('loading');
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The detail stays mounted across tab switches; every reload hands over a new person object, so
  // the receipts reload with it and show what the store holds after a re-extraction.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload when the refreshed person arrives
  useEffect(() => {
    let live = true;
    setHistory('loading');
    void loadHistory().then((entries) => {
      if (live) setHistory(entries);
    });
    return () => {
      live = false;
    };
  }, [person]);

  const save = async () => {
    if (draft === null) return;
    const message = await onRename(draft);
    setError(message);
    if (message === null) setDraft(null);
  };

  const shown = (text: string) => scrubStoredNames(text, people).text;
  const badge = person.pickedAt !== null ? ROSTER.pickedBadge : person.archivedAt !== null ? ROSTER.archivedBadge : null;

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <TextButton label={ROSTER.back} onPress={onBack} />
      <Text role="heading" aria-level={1} style={styles.name}>
        {displayName(person, people)}
      </Text>
      <Text style={styles.meta}>
        {ROSTER.kinds[person.kind]}
        {badge ? ` · ${badge}` : ''}
      </Text>

      {draft === null ? (
        <View style={styles.row}>
          <TextButton label={ROSTER.rename} onPress={() => setDraft(shownNickname(person, people) ?? '')} disabled={busy} />
          {person.kind === 'roster' &&
            (person.pickedAt !== null ? (
              <TextButton label={ROSTER.unpick} onPress={onUnpick} disabled={busy} />
            ) : (
              <TextButton label={ROSTER.pick} onPress={onPick} disabled={busy} />
            ))}
        </View>
      ) : (
        <View style={styles.edit}>
          <TextInput
            accessibilityLabel={ROSTER.nicknameLabel}
            value={draft}
            onChangeText={setDraft}
            maxLength={NICKNAME_MAX_CHARS}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            style={styles.input}
          />
          <View style={styles.row}>
            <TextButton label={ROSTER.save} onPress={() => void save()} disabled={busy} />
            <TextButton
              label={ROSTER.cancel}
              onPress={() => {
                setDraft(null);
                setError(null);
              }}
              disabled={busy}
            />
          </View>
        </View>
      )}
      {error && (
        <Text role="alert" style={styles.error}>
          {error}
        </Text>
      )}

      {person.traits.length > 0 && (
        <View style={styles.section}>
          <Text role="heading" aria-level={2} style={styles.heading}>
            {ROSTER.traits}
          </Text>
          <Text style={styles.body}>{shown(person.traits.join(', '))}</Text>
        </View>
      )}

      <View style={styles.section}>
        <Text role="heading" aria-level={2} style={styles.heading}>
          {ROSTER.history}
        </Text>
        {history === 'loading' ? null : history === null ? (
          <Text style={styles.body}>{ROSTER.loadFailed}</Text>
        ) : history.length === 0 ? (
          <Text style={styles.body}>{ROSTER.noHistory}</Text>
        ) : (
          history.map((h) => (
            <View key={h.mentionId} style={styles.entry}>
              <Text style={styles.week}>{weekOf(h.weekStartsOn)}</Text>
              {h.context ? <Text style={styles.body}>{shown(h.context)}</Text> : null}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 12 },
  name: { fontSize: 28, fontWeight: '600', color: colors.ink },
  meta: { fontSize: 15, color: colors.muted },
  row: { flexDirection: 'row', gap: 20, flexWrap: 'wrap' },
  edit: { gap: 8 },
  input: { borderWidth: 1, borderColor: colors.rule, borderRadius: 10, padding: 12, fontSize: 17, color: colors.ink, minHeight: 48 },
  error: { color: colors.accent, fontSize: 15 },
  section: { gap: 8, marginTop: 12 },
  heading: { fontSize: 17, fontWeight: '600', color: colors.ink },
  body: { fontSize: 16, color: colors.ink, lineHeight: 22 },
  entry: { gap: 2, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule },
  week: { fontSize: 13, color: colors.muted },
  textButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  textButtonLabel: { color: colors.accent, fontSize: 16, fontWeight: '500' },
  disabled: { opacity: 0.5 },
});
