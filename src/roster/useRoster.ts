import { useCallback, useEffect, useRef, useState } from 'react';
import { NicknameError, PersonMissingError, PickKindError } from '../store/people';
import type { RosterStore, StoredPerson } from '../store/roster-store';
import { StoreResetError } from '../store/shared-store';
import { ROSTER } from '../copy';

export type RosterState = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; people: readonly StoredPerson[] };

/** The last change, kept so one tap can take it back. */
export type Undoable =
  | { kind: 'rename'; personId: string; previous: string | null }
  | { kind: 'pick'; previousPickId: string | null }
  | { kind: 'unpick'; previousPickId: string };

/** What an action returns: null on success, else a message to show. */
export type RosterActionResult = string | null;

export interface UseRosterOptions {
  openStore(): Promise<RosterStore>;
  /** True while the Roster tab is on screen; turning true reloads, since extraction runs elsewhere. */
  active: boolean;
  /** The extraction runner's finished-run count; a change while on screen reloads the list. */
  extractedRuns?: number;
  /** Called with a caught error; never with a nickname. */
  onError?(error: unknown): void;
  /** Called after each write the store took (goodparts-5jwk): other tabs may read the new roster. */
  onChanged?(): void;
}

function messageFor(error: unknown): string | null {
  if (error instanceof NicknameError) {
    if (error.reason === 'empty') return ROSTER.nicknameEmpty;
    if (error.reason === 'too-long') return ROSTER.nicknameTooLong;
    return ROSTER.nicknameRealName;
  }
  if (error instanceof PersonMissingError) return ROSTER.personMissing;
  if (error instanceof PickKindError) return ROSTER.pickKind;
  if (error instanceof StoreResetError) return ROSTER.resetting;
  return null;
}

/** Who the store has picked right now, or null. */
const storedPick = async (store: RosterStore): Promise<string | null> =>
  (await store.listPeople()).find((p) => p.pickedAt !== null)?.id ?? null;

/** An expected refusal, not a fault: not reported. */
const expected = (error: unknown) => messageFor(error) !== null;

/**
 * The roster (goodparts-xc4g): every person, reloaded when the tab comes on screen and after each
 * change. Rename, pick and undo pick each keep the change they made in `lastChange`, so `undo`
 * puts it back. Only the newest load may set state, as in useWeekNotes.
 */
export function useRoster({ openStore, active, extractedRuns = 0, onError, onChanged }: UseRosterOptions) {
  const [state, setState] = useState<RosterState>({ status: 'loading' });
  const [lastChange, setLastChange] = useState<Undoable | null>(null);
  const live = useRef(true);
  const deps = useRef({ openStore, onError, onChanged });
  deps.current = { openStore, onError, onChanged };
  const generation = useRef(0);

  const load = useCallback(async () => {
    generation.current += 1;
    const mine = generation.current;
    const current = () => live.current && mine === generation.current;
    try {
      const store = await deps.current.openStore();
      const people = await store.listPeople();
      if (current()) setState({ status: 'ready', people });
    } catch (error) {
      if (!expected(error)) deps.current.onError?.(error);
      if (current()) setState((prev) => (prev.status === 'ready' ? prev : { status: 'failed' }));
    }
  }, []);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  // A reload keeps the list on screen and the detail's nickname draft, so it can run whenever
  // extraction stores a week while the tab is open, not only when the tab comes back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: extractedRuns is the trigger, not an input
  useEffect(() => {
    if (active) void load();
  }, [active, extractedRuns, load]);

  // `change` returns the undo for what it did, read from the store just before the write: the list
  // on screen can be stale (a reload after an earlier write may have failed), and an undo built
  // from it would put back the wrong nickname or pick.
  const write = useCallback(
    async (change: (store: RosterStore) => Promise<Undoable | null>): Promise<RosterActionResult> => {
      let undoable: Undoable | null;
      try {
        undoable = await change(await deps.current.openStore());
      } catch (error) {
        const message = messageFor(error);
        if (message === null) deps.current.onError?.(error);
        // A missing person means the list is out of date: show what the store holds.
        if (error instanceof PersonMissingError) void load();
        return message ?? ROSTER.saveFailed;
      }
      setLastChange(undoable);
      deps.current.onChanged?.();
      await load();
      return null;
    },
    [load],
  );

  const rename = useCallback(
    (person: StoredPerson, nickname: string) =>
      write(async (store) => {
        const stored = (await store.listPeople()).find((p) => p.id === person.id);
        if (!stored) throw new PersonMissingError();
        await store.renameNickname(person.id, nickname);
        return { kind: 'rename', personId: person.id, previous: stored.nickname };
      }),
    [write],
  );
  const pick = useCallback(
    (personId: string) =>
      write(async (store) => {
        const previousPickId = await storedPick(store);
        await store.pickPerson(personId);
        return { kind: 'pick', previousPickId };
      }),
    [write],
  );
  const unpick = useCallback(
    () =>
      write(async (store) => {
        const previousPickId = await storedPick(store);
        await store.unpick();
        return previousPickId === null ? null : { kind: 'unpick', previousPickId };
      }),
    [write],
  );

  const undo = useCallback(async (): Promise<RosterActionResult> => {
    const change = lastChange;
    if (change === null) return null;
    return write(async (store) => {
      if (change.kind === 'rename') await store.restoreNickname(change.personId, change.previous);
      else if (change.previousPickId === null) await store.unpick();
      else await store.pickPerson(change.previousPickId);
      return null;
    });
  }, [lastChange, write]);

  const history = useCallback(async (personId: string) => {
    try {
      return await (await deps.current.openStore()).historyFor(personId);
    } catch (error) {
      if (!expected(error)) deps.current.onError?.(error);
      return null;
    }
  }, []);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  return { state, lastChange, rename, pick, unpick, undo, history, retry };
}
