import { type ReactNode, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { NOTES_COPY } from '../copy';
import { colors } from '../navigation/colors';
import { NOTE_MAX_CHARS, NOTE_MISSING_MESSAGE, type Note } from '../store/notes';
import { dayLabel, weekLabel } from './dates';
import { type NoteActionResult, SAVE_FAILED, type WeekNotesState } from './useWeekNotes';

export interface NotesViewProps {
  state: WeekNotesState;
  /** Height above this view that the keyboard does not cover, e.g. the safe-area top inset. */
  keyboardOffset?: number;
  /** A line under the week, such as the extraction status (goodparts-vj8u); inside the scroll, so the keyboard offset holds. */
  status?: ReactNode;
  onAdd(text: string): Promise<NoteActionResult>;
  onUpdate(noteId: string, text: string): Promise<NoteActionResult>;
  onRemove(noteId: string): Promise<NoteActionResult>;
  onRetry(): void;
}

function Button({ label, onPress, disabled, quiet }: { label: string; onPress(): void; disabled?: boolean; quiet?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={[quiet ? styles.quiet : styles.button, disabled && styles.disabled]}
    >
      <Text style={quiet ? styles.quietLabel : styles.buttonLabel}>{label}</Text>
    </Pressable>
  );
}

interface RowProps {
  note: Note;
  confirming: boolean;
  busy: boolean;
  onEdit(): void;
  onAskDelete(): void;
  onConfirmDelete(): void;
  onKeep(): void;
}

function NoteRow({ note, confirming, busy, onEdit, onAskDelete, onConfirmDelete, onKeep }: RowProps) {
  return (
    <View style={styles.note}>
      <Text style={styles.day}>{dayLabel(note.writtenOn)}</Text>
      <Text style={styles.body}>{note.text}</Text>
      {confirming ? (
        <View style={styles.actions}>
          <Text style={styles.confirm}>{NOTES_COPY.confirmDelete}</Text>
          <Button label={NOTES_COPY.delete} onPress={onConfirmDelete} disabled={busy} quiet />
          <Button label={NOTES_COPY.keep} onPress={onKeep} disabled={busy} quiet />
        </View>
      ) : (
        <View style={styles.actions}>
          <Button label={NOTES_COPY.edit} onPress={onEdit} disabled={busy} quiet />
          <Button label={NOTES_COPY.delete} onPress={onAskDelete} disabled={busy} quiet />
        </View>
      )}
    </View>
  );
}

/**
 * Presentational: this week's notes, and a box to write the next one or edit one. While a save or
 * delete is in flight the box and every row action are locked, so the draft that clears on success
 * is the one that was saved.
 */
export function NotesView({ state, keyboardOffset = 0, status, onAdd, onUpdate, onRemove, onRetry }: NotesViewProps) {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<Note | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (state.status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator accessibilityRole="progressbar" size="large" color={colors.ink} />
      </View>
    );
  }
  if (state.status === 'failed') {
    return (
      <View style={styles.center}>
        <Text style={styles.body}>{NOTES_COPY.failedOpen}</Text>
        <Button label={NOTES_COPY.tryAgain} onPress={onRetry} />
      </View>
    );
  }

  // The hook's actions return a message rather than throw, but a throw must not leave every
  // control locked: always unlock, and show the generic failure.
  const run = async (action: () => Promise<NoteActionResult>, after: () => void) => {
    setBusy(true);
    let error: NoteActionResult;
    try {
      error = await action();
    } catch {
      error = SAVE_FAILED;
    } finally {
      setBusy(false);
    }
    setMessage(error);
    if (error === null) after();
    // The note being edited is gone: leave edit mode and keep the text, so "Save note" keeps it.
    if (error === NOTE_MISSING_MESSAGE) setEditing(null);
  };
  const save = () =>
    run(
      () => (editing ? onUpdate(editing.id, draft) : onAdd(draft)),
      () => {
        setDraft('');
        setEditing(null);
      },
    );
  const startEdit = (note: Note) => {
    setEditing(note);
    setDraft(note.text);
    setConfirmingId(null);
    setMessage(null);
  };
  const cancelEdit = () => {
    setEditing(null);
    setDraft('');
    setMessage(null);
  };
  const empty = draft.trim().length === 0;

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding" keyboardVerticalOffset={keyboardOffset}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.title}>
          {NOTES_COPY.title}
        </Text>
        <Text style={styles.week}>{weekLabel(state.weekStartsOn)}</Text>
        {status}
        {state.notes.length === 0 ? <Text style={styles.muted}>{NOTES_COPY.empty}</Text> : null}
        {state.notes.map((note) => (
          <NoteRow
            key={note.id}
            note={note}
            confirming={confirmingId === note.id}
            busy={busy}
            onEdit={() => startEdit(note)}
            onAskDelete={() => setConfirmingId(note.id)}
            onKeep={() => setConfirmingId(null)}
            onConfirmDelete={() =>
              run(
                () => onRemove(note.id),
                () => {
                  setConfirmingId(null);
                  if (editing?.id === note.id) cancelEdit();
                },
              )
            }
          />
        ))}
      </ScrollView>
      <View style={styles.composer}>
        <TextInput
          accessibilityLabel={editing ? NOTES_COPY.editNote : NOTES_COPY.newNote}
          placeholder={NOTES_COPY.placeholder}
          placeholderTextColor={colors.muted}
          multiline
          maxLength={NOTE_MAX_CHARS}
          value={draft}
          onChangeText={setDraft}
          editable={!busy}
          style={styles.input}
        />
        {message ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {message}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button label={editing ? NOTES_COPY.saveChanges : NOTES_COPY.save} onPress={save} disabled={empty || busy} />
          {editing ? <Button label={NOTES_COPY.cancel} onPress={cancelEdit} disabled={busy} quiet /> : null}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  page: { padding: 24, gap: 12 },
  title: { fontSize: 24, fontWeight: '600', color: colors.ink },
  week: { fontSize: 15, color: colors.muted, marginBottom: 8 },
  muted: { fontSize: 16, color: colors.muted },
  note: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.rule, gap: 6 },
  day: { fontSize: 13, fontWeight: '600', color: colors.muted },
  body: { fontSize: 16, lineHeight: 22, color: colors.ink },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  confirm: { fontSize: 15, color: colors.ink },
  composer: { padding: 16, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule, backgroundColor: colors.paper },
  input: { minHeight: 88, maxHeight: 200, padding: 12, fontSize: 16, color: colors.ink, borderWidth: 1, borderColor: colors.rule, borderRadius: 8, textAlignVertical: 'top' },
  error: { fontSize: 14, color: colors.accent },
  button: { minHeight: 44, paddingHorizontal: 20, justifyContent: 'center', borderRadius: 8, backgroundColor: colors.ink },
  buttonLabel: { fontSize: 16, fontWeight: '600', color: colors.paper },
  quiet: { minHeight: 44, paddingHorizontal: 4, justifyContent: 'center' },
  quietLabel: { fontSize: 15, color: colors.accent },
  disabled: { opacity: 0.4 },
});
