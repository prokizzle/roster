import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../navigation/colors';
import type { HistoryEntry } from '../store/people';
import type { StoredPerson } from '../store/roster-store';
import { ROSTER } from '../copy';
import { PersonDetail, TextButton } from './PersonDetail';
import { displayName, rosterSections } from './sections';
import type { RosterActionResult, RosterState, Undoable } from './useRoster';

export interface RosterViewProps {
  state: RosterState;
  lastChange: Undoable | null;
  onRename(person: StoredPerson, nickname: string): Promise<RosterActionResult>;
  onPick(personId: string): Promise<RosterActionResult>;
  onUnpick(): Promise<RosterActionResult>;
  onUndo(): Promise<RosterActionResult>;
  loadHistory(personId: string): Promise<HistoryEntry[] | null>;
  onRetry(): void;
}

const CHANGE_MESSAGE: Record<Undoable['kind'], string> = {
  rename: ROSTER.renamed,
  pick: ROSTER.picked,
  unpick: ROSTER.unpicked,
};

function PersonRow({ person, everyone, onOpen }: { person: StoredPerson; everyone: readonly StoredPerson[]; onOpen(): void }) {
  const name = displayName(person, everyone);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={onOpen} style={styles.person}>
      <Text style={styles.personName}>{name}</Text>
    </Pressable>
  );
}

function Section({ title, people, everyone, onOpen }: { title: string; people: readonly StoredPerson[]; everyone: readonly StoredPerson[]; onOpen(id: string): void }) {
  if (people.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text role="heading" aria-level={2} style={styles.heading}>
        {title}
      </Text>
      {people.map((p) => (
        <PersonRow key={p.id} person={p} everyone={everyone} onOpen={() => onOpen(p.id)} />
      ))}
    </View>
  );
}

/**
 * Presentational: the roster by section (the pick, the open roster, friends and family, the
 * archive), or one person's detail. After a rename or a pick, a bar offers Undo until the next
 * change. While a change is saving, every action is locked.
 */
export function RosterView({ state, lastChange, onRename, onPick, onUnpick, onUndo, loadHistory, onRetry }: RosterViewProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (state.status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator accessibilityLabel={ROSTER.loading} size="large" color={colors.ink} />
      </View>
    );
  }
  if (state.status === 'failed') {
    return (
      <View style={styles.center}>
        <Text style={styles.body}>{ROSTER.loadFailed}</Text>
        <TextButton label={ROSTER.retry} onPress={onRetry} />
      </View>
    );
  }

  const run = async (action: () => Promise<RosterActionResult>): Promise<RosterActionResult> => {
    setBusy(true);
    let result: RosterActionResult;
    try {
      result = await action();
    } catch {
      result = ROSTER.saveFailed;
    } finally {
      setBusy(false);
    }
    setMessage(result);
    return result;
  };

  // A failed undo keeps its change, so the error shows above the bar and Undo stays to retry.
  const bar = (
    <>
      {message ? (
        <Text role="alert" style={styles.message}>
          {message}
        </Text>
      ) : null}
      {lastChange ? (
        <View style={styles.bar}>
          <Text role="status" style={styles.barText}>
            {CHANGE_MESSAGE[lastChange.kind]}
          </Text>
          <TextButton label={ROSTER.undo} onPress={() => void run(onUndo)} disabled={busy} />
        </View>
      ) : null}
    </>
  );

  const open = openId === null ? undefined : state.people.find((p) => p.id === openId);
  if (open) {
    return (
      <View style={styles.root}>
        <PersonDetail
          person={open}
          people={state.people}
          busy={busy}
          onBack={() => {
            setOpenId(null);
            setMessage(null);
          }}
          onRename={async (nickname) => {
            setBusy(true);
            let result: RosterActionResult;
            try {
              result = await onRename(open, nickname);
            } catch {
              result = ROSTER.saveFailed;
            } finally {
              setBusy(false);
            }
            // The reload drops a removed person, which unmounts the detail and its inline
            // message, so personMissing goes to the bar that the list keeps showing, and only there.
            const missing = result === ROSTER.personMissing;
            setMessage(missing ? result : null);
            return missing ? null : result;
          }}
          onPick={() => void run(() => onPick(open.id))}
          onUnpick={() => void run(onUnpick)}
          loadHistory={() => loadHistory(open.id)}
        />
        {bar}
      </View>
    );
  }

  const sections = rosterSections(state.people);
  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text role="heading" aria-level={1} style={styles.title}>
          {ROSTER.title}
        </Text>
        {state.people.length === 0 && <Text style={styles.body}>{ROSTER.empty}</Text>}
        <Section title={ROSTER.sections.picked} people={sections.picked ? [sections.picked] : []} everyone={state.people} onOpen={setOpenId} />
        <Section title={ROSTER.sections.open} people={sections.open} everyone={state.people} onOpen={setOpenId} />
        <Section title={ROSTER.sections.others} people={sections.others} everyone={state.people} onOpen={setOpenId} />
        <Section title={ROSTER.sections.archived} people={sections.archived} everyone={state.people} onOpen={setOpenId} />
      </ScrollView>
      {bar}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  page: { padding: 20, gap: 20 },
  title: { fontSize: 28, fontWeight: '600', color: colors.ink },
  section: { gap: 4 },
  heading: { fontSize: 15, fontWeight: '600', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  person: { minHeight: 48, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.rule },
  personName: { fontSize: 18, color: colors.ink },
  body: { fontSize: 16, color: colors.ink, lineHeight: 22 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 8, backgroundColor: colors.rule },
  barText: { fontSize: 15, color: colors.ink, flexShrink: 1 },
  message: { paddingHorizontal: 20, paddingVertical: 12, color: colors.accent, fontSize: 15, backgroundColor: colors.rule },
});
