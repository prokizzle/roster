import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { checkNoteText, NOTE_MAX_CHARS, type Note, NoteMissingError } from '../store/notes';
import type { RosterStore } from '../store/roster-store';
import { AppState } from 'react-native';
import { useWeekNotes, WEEK_CHECK_MS } from './useWeekNotes';

/**
 * An in-memory stand-in for the store's note queries: jsdom cannot load node:sqlite, and the
 * SQL itself is covered by src/store/notes.test.ts. Text goes through the real checkNoteText.
 */
async function freshStore(): Promise<RosterStore> {
  let rows: Note[] = [];
  let seq = 0;
  const store = {
    upsertWeek: async (startsOn: string) => ({ id: `week-${startsOn}`, startsOn, status: 'pending', extractedAt: null, revision: 0 }),
    notesForWeek: async (weekId: string) => rows.filter((n) => n.weekId === weekId),
    addNote: async (weekId: string, writtenOn: string, text: string) => {
      seq += 1;
      const note: Note = { id: `n${seq}`, weekId, writtenOn, text: checkNoteText(text), createdAt: '', updatedAt: '' };
      rows = [...rows, note];
      return note;
    },
    updateNote: async (id: string, text: string) => {
      const clean = checkNoteText(text);
      if (!rows.some((n) => n.id === id)) throw new NoteMissingError();
      rows = rows.map((n) => (n.id === id ? { ...n, text: clean } : n));
    },
    removeNote: async (id: string) => {
      rows = rows.filter((n) => n.id !== id);
    },
  };
  return store as unknown as RosterStore;
}

async function ready(store: RosterStore, today = '2026-11-05', onError = vi.fn()) {
  const hook = renderHook(() => useWeekNotes({ openStore: async () => store, today: () => today, onError }));
  await waitFor(() => expect(hook.result.current.state.status).toBe('ready'));
  return { ...hook, onError };
}

const notes = (state: ReturnType<typeof useWeekNotes>['state']) => (state.status === 'ready' ? state.notes.map((n) => n.text) : []);

describe('useWeekNotes (goodparts-4h8f)', () => {
  it('keeps the newest list when an older load finishes last', async () => {
    const store = await freshStore();
    const realRead = store.notesForWeek;
    let gate: Promise<void> | null = null;
    let release = () => {};
    store.notesForWeek = async (weekId: string) => {
      const snapshot = await realRead(weekId);
      if (gate) await gate;
      return snapshot;
    };
    const { result } = await ready(store);
    gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first: Promise<string | null> = Promise.resolve(null);
    act(() => {
      first = result.current.add('Older.');
    });
    await waitFor(() => expect(gate).not.toBeNull());
    gate = null;
    await act(async () => {
      await result.current.add('Newer.');
    });
    expect(notes(result.current.state)).toEqual(['Older.', 'Newer.']);
    await act(async () => {
      release();
      await first;
    });
    expect(notes(result.current.state)).toEqual(['Older.', 'Newer.']);
  });

  it('retries a failed reload on the next check, with no further write', async () => {
    const store = await freshStore();
    const realRead = store.notesForWeek;
    let failReads = false;
    store.notesForWeek = async (weekId: string) => {
      if (failReads) throw new Error('disk');
      return realRead(weekId);
    };
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { result } = await ready(store);
      failReads = true;
      await act(async () => {
        await result.current.add('Saved while reads failed.');
      });
      expect(notes(result.current.state)).toEqual([]);
      failReads = false;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(WEEK_CHECK_MS);
      });
      await waitFor(() => expect(notes(result.current.state)).toEqual(['Saved while reads failed.']));
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the text and reloads when the note being edited is already gone', async () => {
    const store = await freshStore();
    const onError = vi.fn();
    const { result } = await ready(store, '2026-11-05', onError);
    await act(async () => {
      await result.current.add('Deleted elsewhere.');
    });
    const id = result.current.state.status === 'ready' ? result.current.state.notes[0].id : '';
    await store.removeNote(id);
    let outcome: string | null = null;
    await act(async () => {
      outcome = await result.current.update(id, 'My edit.');
    });
    expect(outcome).toBe(new NoteMissingError().message);
    expect(onError).not.toHaveBeenCalled();
    await waitFor(() => expect(notes(result.current.state)).toEqual([]));
  });

  it('keeps the list on screen when the reload after a save fails, and reports it', async () => {
    const store = await freshStore();
    const realRead = store.notesForWeek;
    let failReads = false;
    store.notesForWeek = async (weekId: string) => {
      if (failReads) throw new Error('disk');
      return realRead(weekId);
    };
    const { result, onError } = await ready(store);
    await act(async () => {
      await result.current.add('First.');
    });
    failReads = true;
    let outcome: string | null = 'unset';
    await act(async () => {
      outcome = await result.current.add('Second.');
    });
    expect(outcome).toBeNull();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'disk' }));
    expect(result.current.state.status).toBe('ready');
    expect(notes(result.current.state)).toEqual(['First.']);
  });

  it('opens this week, empty, filed under its Monday', async () => {
    const { result } = await ready(await freshStore());
    expect(result.current.state).toMatchObject({ status: 'ready', weekStartsOn: '2026-11-02', notes: [] });
  });

  it('adds today’s note, edits it and removes it, reloading after each', async () => {
    const { result } = await ready(await freshStore());
    let outcome: string | null = 'unset';
    await act(async () => {
      outcome = await result.current.add('Lunch with Spotter.');
    });
    expect(outcome).toBeNull();
    expect(notes(result.current.state)).toEqual(['Lunch with Spotter.']);
    const id = result.current.state.status === 'ready' ? result.current.state.notes[0].id : '';
    expect(result.current.state.status === 'ready' && result.current.state.notes[0].writtenOn).toBe('2026-11-05');

    await act(async () => {
      outcome = await result.current.update(id, 'Lunch, and he was late.');
    });
    expect(outcome).toBeNull();
    expect(notes(result.current.state)).toEqual(['Lunch, and he was late.']);

    await act(async () => {
      outcome = await result.current.remove(id);
    });
    expect(outcome).toBeNull();
    expect(notes(result.current.state)).toEqual([]);
  });

  it('files a note under the week it is saved in, after the tab sat open over midnight', async () => {
    let today = '2026-11-08';
    const store = await freshStore();
    const { result } = renderHook(() => useWeekNotes({ openStore: async () => store, today: () => today }));
    await waitFor(() => expect(result.current.state).toMatchObject({ status: 'ready', weekStartsOn: '2026-11-02' }));
    today = '2026-11-09';
    await act(async () => {
      await result.current.add('Monday already.');
    });
    expect(result.current.state).toMatchObject({ status: 'ready', weekStartsOn: '2026-11-09' });
    expect(notes(result.current.state)).toEqual(['Monday already.']);
    expect(await store.notesForWeek('week-2026-11-02')).toEqual([]);
  });

  it('moves to the new week on its own once the shown week ends, with no write', async () => {
    let today = '2026-11-08';
    const store = await freshStore();
    await store.addNote('week-2026-11-02', '2026-11-08', 'Sunday note.');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { result } = renderHook(() => useWeekNotes({ openStore: async () => store, today: () => today }));
      await waitFor(() => expect(notes(result.current.state)).toEqual(['Sunday note.']));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(WEEK_CHECK_MS);
      });
      expect(result.current.state).toMatchObject({ weekStartsOn: '2026-11-02' });
      today = '2026-11-09';
      await act(async () => {
        await vi.advanceTimersByTimeAsync(WEEK_CHECK_MS);
      });
      await waitFor(() => expect(result.current.state).toMatchObject({ status: 'ready', weekStartsOn: '2026-11-09', notes: [] }));
    } finally {
      vi.useRealTimers();
    }
  });

  it('checks the week again when the app comes back to the foreground', async () => {
    let today = '2026-11-08';
    let onChange: ((state: string) => void) | undefined;
    const remove = vi.fn();
    const listen = vi.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, handler: (state: string) => void) => {
      onChange = handler;
      return { remove };
    }) as typeof AppState.addEventListener);
    try {
      const { result, unmount } = renderHook(() => useWeekNotes({ openStore: freshStore, today: () => today }));
      await waitFor(() => expect(result.current.state).toMatchObject({ weekStartsOn: '2026-11-02' }));
      today = '2026-11-09';
      act(() => onChange?.('background'));
      expect(result.current.state).toMatchObject({ weekStartsOn: '2026-11-02' });
      act(() => onChange?.('active'));
      await waitFor(() => expect(result.current.state).toMatchObject({ weekStartsOn: '2026-11-09' }));
      unmount();
      expect(remove).toHaveBeenCalled();
    } finally {
      listen.mockRestore();
    }
  });

  it('returns the validation message for an empty or too-long note, and reports nothing', async () => {
    const { result, onError } = await ready(await freshStore());
    let empty: string | null = null;
    let long: string | null = null;
    await act(async () => {
      empty = await result.current.add('   ');
      long = await result.current.add('x'.repeat(NOTE_MAX_CHARS + 1));
    });
    expect(empty).toMatch(/\S/);
    expect(long).toMatch(/\S/);
    expect(empty).not.toBe(long);
    expect(onError).not.toHaveBeenCalled();
    expect(notes(result.current.state)).toEqual([]);
  });

  it('keeps the list and reports the error when a write fails', async () => {
    const store = await freshStore();
    const { result, onError } = await ready(store);
    const boom = new Error('disk full');
    vi.spyOn(store, 'addNote').mockRejectedValueOnce(boom);
    let outcome: string | null = null;
    await act(async () => {
      outcome = await result.current.add('Gym.');
    });
    expect(outcome).toBe("That didn't save. Try again, babe.");
    expect(onError).toHaveBeenCalledWith(boom);
    expect(result.current.state.status).toBe('ready');
  });

  it('fails when the store does not open, and retry loads it', async () => {
    const store = await freshStore();
    const onError = vi.fn();
    const openStore = vi.fn<() => Promise<RosterStore>>().mockRejectedValueOnce(new Error('locked')).mockResolvedValue(store);
    const { result } = renderHook(() => useWeekNotes({ openStore, today: () => '2026-11-05', onError }));
    await waitFor(() => expect(result.current.state.status).toBe('failed'));
    expect(onError).toHaveBeenCalledTimes(1);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
  });

  it('asks for extraction after each saved change, and not after a refused one (goodparts-vj8u)', async () => {
    const store = await freshStore();
    const onSaved = vi.fn();
    const hook = renderHook(() => useWeekNotes({ openStore: async () => store, today: () => '2026-11-05', onSaved }));
    await waitFor(() => expect(hook.result.current.state.status).toBe('ready'));
    await act(async () => {
      await hook.result.current.add('Gym with Spotter.');
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    await act(async () => {
      expect(await hook.result.current.add('   ')).not.toBeNull();
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    const [note] = await store.notesForWeek('week-2026-11-02');
    await act(async () => {
      await hook.result.current.update(note.id, 'Gym with Spotter, again.');
      await hook.result.current.remove(note.id);
    });
    expect(onSaved).toHaveBeenCalledTimes(3);
  });

  it('refuses a write before the week has loaded', async () => {
    const { result } = renderHook(() => useWeekNotes({ openStore: () => new Promise<RosterStore>(() => {}), today: () => '2026-11-05' }));
    let outcome: string | null = null;
    await act(async () => {
      outcome = await result.current.add('Too early.');
    });
    expect(outcome).toBe("That didn't save. Try again, babe.");
  });
});
