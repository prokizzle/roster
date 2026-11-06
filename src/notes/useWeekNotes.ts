import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { NOTES_COPY } from '../copy';
import { mondayOf } from '../episode/sample-week';
import { type Note, NoteMissingError, NoteTextError } from '../store/notes';
import type { RosterStore } from '../store/roster-store';

export type WeekNotesState =
  | { status: 'loading' }
  | { status: 'ready'; weekStartsOn: string; weekId: string; notes: readonly Note[] }
  | { status: 'failed' };

export interface UseWeekNotesOptions {
  openStore(): Promise<RosterStore>;
  /** Today's local date, YYYY-MM-DD. New notes are dated today and filed under its week. */
  today(): string;
  /** Called with a caught error; never with note text. */
  onError?(error: unknown): void;
  /** Called after a note is added, changed or deleted: the week needs extracting again (goodparts-vj8u). */
  onSaved?(): void;
}

/** What an add, edit or delete returns: null on success, else a message to show. */
export type NoteActionResult = string | null;

export const SAVE_FAILED = NOTES_COPY.saveFailed;

/** How often an open Notes tab checks whether the week on screen has ended. A string compare. */
export const WEEK_CHECK_MS = 60_000;

/**
 * This week's notes (goodparts-4h8f): loads on mount, and reloads after every change so the list
 * always shows what the store holds. A write that fails keeps the list as it was and returns a
 * message; the draft stays with the caller.
 */
export function useWeekNotes({ openStore, today, onError, onSaved }: UseWeekNotesOptions) {
  const [state, setState] = useState<WeekNotesState>({ status: 'loading' });
  const live = useRef(true);
  const deps = useRef({ openStore, today, onError, onSaved });
  deps.current = { openStore, today, onError, onSaved };

  // The rollover timer, the foreground check and a save can each start a load, and they can finish
  // out of order. Only the newest load may set state. A reload that fails keeps the list already
  // shown and is marked stale, so the next check reloads it even within the same week; only a
  // first open that fails shows the error.
  const generation = useRef(0);
  const stale = useRef(false);
  const load = useCallback(async () => {
    generation.current += 1;
    const mine = generation.current;
    const current = () => live.current && mine === generation.current;
    try {
      const store = await deps.current.openStore();
      const week = await store.upsertWeek(mondayOf(deps.current.today()));
      const notes = await store.notesForWeek(week.id);
      if (current()) {
        stale.current = false;
        setState({ status: 'ready', weekStartsOn: week.startsOn, weekId: week.id, notes });
      }
    } catch (error) {
      deps.current.onError?.(error);
      if (current()) {
        stale.current = true;
        setState((prev) => (prev.status === 'ready' ? prev : { status: 'failed' }));
      }
    }
  }, []);

  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
    };
  }, [load]);

  // Screens stay mounted (AppShell), so a tab left open over Sunday midnight would keep showing
  // last week. Reload when the app comes back to the foreground, and once a minute while open, if
  // the week on screen is no longer this week. The draft lives in the view and is kept.
  const shownWeek = state.status === 'ready' ? state.weekStartsOn : null;
  useEffect(() => {
    if (shownWeek === null) return;
    const check = () => {
      if (stale.current || mondayOf(deps.current.today()) !== shownWeek) void load();
    };
    const timer = setInterval(check, WEEK_CHECK_MS);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') check();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [shownWeek, load]);

  const write = useCallback(
    async (change: (store: RosterStore) => Promise<unknown>): Promise<NoteActionResult> => {
      if (state.status !== 'ready') return SAVE_FAILED;
      try {
        const store = await deps.current.openStore();
        await change(store);
      } catch (error) {
        if (error instanceof NoteTextError) return error.message;
        if (error instanceof NoteMissingError) {
          // The list on screen is out of date: show what the store holds, and keep the draft.
          void load();
          return error.message;
        }
        deps.current.onError?.(error);
        return SAVE_FAILED;
      }
      deps.current.onSaved?.();
      await load();
      return null;
    },
    [state, load],
  );

  // A note is filed under the week of the day it is saved, not the week on screen: a tab left open
  // over Sunday midnight would otherwise put Monday's note in last week, out of view.
  const add = useCallback(
    (text: string) =>
      write(async (store) => {
        const today = deps.current.today();
        const week = await store.upsertWeek(mondayOf(today));
        return store.addNote(week.id, today, text);
      }),
    [write],
  );
  const update = useCallback((noteId: string, text: string) => write((store) => store.updateNote(noteId, text)), [write]);
  const remove = useCallback((noteId: string) => write((store) => store.removeNote(noteId)), [write]);
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  return { state, add, update, remove, retry };
}
