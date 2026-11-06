import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { checkNickname, PersonMissingError, PickKindError } from '../store/people';
import type { RosterStore, StoredPerson } from '../store/roster-store';
import { StoreResetError } from '../store/shared-store';
import { ROSTER } from '../copy';
import { useRoster } from './useRoster';

/**
 * An in-memory stand-in for the store's people queries: jsdom cannot load node:sqlite, and the
 * SQL is covered by src/store/people.test.ts. Nicknames go through the real checkNickname.
 */
function fakeStore(initial: StoredPerson[]) {
  let people = initial.map((p) => ({ ...p }));
  const find = (id: string) => {
    const p = people.find((x) => x.id === id);
    if (!p) throw new PersonMissingError();
    return p;
  };
  const store = {
    listPeople: vi.fn(async () => people.map((p) => ({ ...p }))),
    renameNickname: vi.fn(async (id: string, nickname: string) => {
      const clean = checkNickname(nickname);
      find(id);
      people = people.map((p) => (p.id === id ? { ...p, nickname: clean } : p));
    }),
    restoreNickname: vi.fn(async (id: string, nickname: string | null) => {
      find(id);
      people = people.map((p) => (p.id === id ? { ...p, nickname } : p));
    }),
    pickPerson: vi.fn(async (id: string) => {
      if (find(id).kind !== 'roster') throw new PickKindError();
      people = people.map((p) => (p.kind !== 'roster' ? p : { ...p, pickedAt: p.id === id ? 't' : null, archivedAt: p.id === id ? null : 't' }));
    }),
    unpick: vi.fn(async () => {
      people = people.map((p) => (p.kind === 'roster' ? { ...p, pickedAt: null, archivedAt: null } : p));
    }),
    historyFor: vi.fn(async () => [{ mentionId: 'm1', weekStartsOn: '2026-11-02', relationship: 'date', context: 'Tacos.' }]),
    remove: (id: string) => {
      people = people.filter((p) => p.id !== id);
    },
  };
  return store;
}

const person = (id: string, over: Partial<StoredPerson> = {}): StoredPerson => ({
  id,
  knownAs: `Zorvath ${id}`,
  kind: 'roster',
  nickname: `nick ${id}`,
  firstName: 'Zorvath',
  traits: [],
  aliases: [],
  pickedAt: null,
  archivedAt: null,
  ...over,
});

async function ready(store: ReturnType<typeof fakeStore>, onError = vi.fn()) {
  const hook = renderHook(({ active }) => useRoster({ openStore: async () => store as unknown as RosterStore, active, onError }), {
    initialProps: { active: true },
  });
  await waitFor(() => expect(hook.result.current.state.status).toBe('ready'));
  return { ...hook, onError };
}

const people = (state: ReturnType<typeof useRoster>['state']) => (state.status === 'ready' ? state.people : []);
const nick = (state: ReturnType<typeof useRoster>['state'], id: string) => people(state).find((p) => p.id === id)?.nickname;

describe('useRoster (goodparts-xc4g)', () => {
  it('does not load until the tab is on screen, then reloads each time it comes back', async () => {
    const store = fakeStore([person('a')]);
    const hook = renderHook(({ active }) => useRoster({ openStore: async () => store as unknown as RosterStore, active }), {
      initialProps: { active: false },
    });
    expect(store.listPeople).not.toHaveBeenCalled();
    hook.rerender({ active: true });
    await waitFor(() => expect(hook.result.current.state.status).toBe('ready'));
    hook.rerender({ active: false });
    hook.rerender({ active: true });
    await waitFor(() => expect(store.listPeople).toHaveBeenCalledTimes(2));
  });

  it('reloads when extraction finishes a run while the tab is on screen, keeping the list', async () => {
    const store = fakeStore([person('a')]);
    const hook = renderHook(
      ({ runs }) => useRoster({ openStore: async () => store as unknown as RosterStore, active: true, extractedRuns: runs }),
      { initialProps: { runs: 0 } },
    );
    await waitFor(() => expect(hook.result.current.state.status).toBe('ready'));
    hook.rerender({ runs: 1 });
    await waitFor(() => expect(store.listPeople).toHaveBeenCalledTimes(2));
    expect(hook.result.current.state.status).toBe('ready');
  });

  it('tells onChanged after each write the store took, rename and undo, not after a refused one (goodparts-5jwk)', async () => {
    const store = fakeStore([person('a', { nickname: 'gym guy' })]);
    const onChanged = vi.fn();
    const { result } = renderHook(() => useRoster({ openStore: async () => store as unknown as RosterStore, active: true, onChanged }));
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    await act(async () => {
      await result.current.rename(person('a'), 'Dr Zorvath');
    });
    expect(onChanged).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.rename(person('a'), 'climber');
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.undo();
    });
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('renames, then undo puts the old nickname back', async () => {
    const store = fakeStore([person('a', { nickname: 'gym guy' })]);
    const { result } = await ready(store);
    let message: string | null = 'x';
    await act(async () => {
      message = await result.current.rename(people(result.current.state)[0], 'the spotter');
    });
    expect(message).toBeNull();
    expect(nick(result.current.state, 'a')).toBe('the spotter');
    expect(result.current.lastChange).toEqual({ kind: 'rename', personId: 'a', previous: 'gym guy' });
    await act(async () => {
      await result.current.undo();
    });
    expect(store.restoreNickname).toHaveBeenCalledWith('a', 'gym guy');
    expect(nick(result.current.state, 'a')).toBe('gym guy');
    expect(result.current.lastChange).toBeNull();
  });

  it('returns a message for a refused nickname and does not report it', async () => {
    const store = fakeStore([person('a')]);
    const { result, onError } = await ready(store);
    let message: string | null = null;
    await act(async () => {
      message = await result.current.rename(people(result.current.state)[0], '  ');
    });
    expect(message).toBe(ROSTER.nicknameEmpty);
    await act(async () => {
      message = await result.current.rename(people(result.current.state)[0], 'Dr Zorvath');
    });
    expect(message).toBe(ROSTER.nicknameRealName);
    await act(async () => {
      message = await result.current.rename(people(result.current.state)[0], 'x'.repeat(41));
    });
    expect(message).toBe(ROSTER.nicknameTooLong);
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.lastChange).toBeNull();
  });

  it('picks, and undo with no earlier pick reopens the roster', async () => {
    const store = fakeStore([person('a'), person('b')]);
    const { result } = await ready(store);
    await act(async () => {
      await result.current.pick('a');
    });
    expect(people(result.current.state).find((p) => p.id === 'b')?.archivedAt).not.toBeNull();
    expect(result.current.lastChange).toEqual({ kind: 'pick', previousPickId: null });
    await act(async () => {
      await result.current.undo();
    });
    expect(store.unpick).toHaveBeenCalled();
    expect(people(result.current.state).every((p) => p.archivedAt === null && p.pickedAt === null)).toBe(true);
  });

  it('refuses to pick family, with a message', async () => {
    const store = fakeStore([person('mom', { kind: 'family' })]);
    const { result, onError } = await ready(store);
    let message: string | null = null;
    await act(async () => {
      message = await result.current.pick('mom');
    });
    expect(message).toBe(ROSTER.pickKind);
    expect(onError).not.toHaveBeenCalled();
  });

  it('switching the pick, then undo, gives the pick back to the first person', async () => {
    const store = fakeStore([person('a'), person('b')]);
    const { result } = await ready(store);
    await act(async () => {
      await result.current.pick('a');
    });
    await act(async () => {
      await result.current.pick('b');
    });
    expect(result.current.lastChange).toEqual({ kind: 'pick', previousPickId: 'a' });
    await act(async () => {
      await result.current.undo();
    });
    expect(store.pickPerson).toHaveBeenLastCalledWith('a');
  });

  it('builds the undo from the store, not a list left stale by a failed reload', async () => {
    const store = fakeStore([person('a', { nickname: 'gym guy' }), person('b')]);
    const { result } = await ready(store);
    const realList = store.listPeople.getMockImplementation() as () => Promise<StoredPerson[]>;
    // The reload after the first pick fails, so the list on screen still shows nobody picked.
    store.listPeople.mockImplementationOnce(realList).mockRejectedValueOnce(new Error('read'));
    await act(async () => {
      await result.current.pick('a');
    });
    expect(people(result.current.state).every((p) => p.pickedAt === null)).toBe(true);
    await act(async () => {
      await result.current.pick('b');
    });
    expect(result.current.lastChange).toEqual({ kind: 'pick', previousPickId: 'a' });
    await act(async () => {
      await result.current.undo();
    });
    expect(store.pickPerson).toHaveBeenLastCalledWith('a');

    store.listPeople.mockImplementationOnce(realList).mockRejectedValueOnce(new Error('read'));
    const stale = people(result.current.state).find((p) => p.id === 'a') as StoredPerson;
    await act(async () => {
      await result.current.rename(stale, 'the spotter');
    });
    await act(async () => {
      await result.current.rename(stale, 'the climber');
    });
    expect(result.current.lastChange).toEqual({ kind: 'rename', personId: 'a', previous: 'the spotter' });
  });

  it('undo pick, then undo, picks them again', async () => {
    const store = fakeStore([person('a', { pickedAt: 't' }), person('b', { archivedAt: 't' })]);
    const { result } = await ready(store);
    await act(async () => {
      await result.current.unpick();
    });
    expect(result.current.lastChange).toEqual({ kind: 'unpick', previousPickId: 'a' });
    await act(async () => {
      await result.current.undo();
    });
    expect(store.pickPerson).toHaveBeenLastCalledWith('a');
  });

  it('a person gone from the store reloads the list and says so', async () => {
    const store = fakeStore([person('a'), person('b')]);
    const { result } = await ready(store);
    const stale = people(result.current.state)[0];
    store.remove('a');
    let message: string | null = null;
    await act(async () => {
      message = await result.current.rename(stale, 'the nurse');
    });
    expect(message).toBe(ROSTER.personMissing);
    await waitFor(() => expect(people(result.current.state).map((p) => p.id)).toEqual(['b']));
  });

  it('a write during "Delete everything" says so and is not reported', async () => {
    const store = fakeStore([person('a')]);
    const onError = vi.fn();
    let resetting = false;
    const hook = renderHook(() =>
      useRoster({
        openStore: async () => {
          if (resetting) throw new StoreResetError();
          return store as unknown as RosterStore;
        },
        active: true,
        onError,
      }),
    );
    await waitFor(() => expect(hook.result.current.state.status).toBe('ready'));
    resetting = true;
    let message: string | null = null;
    await act(async () => {
      message = await hook.result.current.pick('a');
    });
    expect(message).toBe(ROSTER.resetting);
    expect(onError).not.toHaveBeenCalled();
    expect(store.pickPerson).not.toHaveBeenCalled();
  });

  it('an unexpected write failure is reported and keeps the list', async () => {
    const store = fakeStore([person('a')]);
    store.pickPerson.mockRejectedValueOnce(new Error('disk'));
    const { result, onError } = await ready(store);
    let message: string | null = null;
    await act(async () => {
      message = await result.current.pick('a');
    });
    expect(message).toBe(ROSTER.saveFailed);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(people(result.current.state)).toHaveLength(1);
  });

  it('a first open that fails shows the error; retry loads', async () => {
    const store = fakeStore([person('a')]);
    let fail = true;
    const onError = vi.fn();
    const hook = renderHook(() =>
      useRoster({
        openStore: async () => {
          if (fail) throw new Error('open');
          return store as unknown as RosterStore;
        },
        active: true,
        onError,
      }),
    );
    await waitFor(() => expect(hook.result.current.state.status).toBe('failed'));
    expect(onError).toHaveBeenCalledTimes(1);
    fail = false;
    act(() => hook.result.current.retry());
    await waitFor(() => expect(hook.result.current.state.status).toBe('ready'));
  });

  it('loads a person’s history, and returns null when it cannot', async () => {
    const store = fakeStore([person('a')]);
    const { result, onError } = await ready(store);
    expect(await result.current.history('a')).toHaveLength(1);
    store.historyFor.mockRejectedValueOnce(new Error('read'));
    expect(await result.current.history('a')).toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('undo with nothing to undo does nothing', async () => {
    const store = fakeStore([person('a')]);
    const { result } = await ready(store);
    let message: string | null = 'x';
    await act(async () => {
      message = await result.current.undo();
    });
    expect(message).toBeNull();
    expect(store.unpick).not.toHaveBeenCalled();
  });
});
