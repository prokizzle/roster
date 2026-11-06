import type { RosterStore } from './roster-store';

/**
 * The app's one store connection (goodparts-fzhh), shared by every screen. Like `memoOpen`, a
 * rejected open is dropped so "Try again" opens again. `wipe` is "Delete everything": it hands the
 * open connection, if any, to the wipe so the file is closed before it is deleted, and forgets it,
 * so the next screen to ask opens a fresh, empty store. An open asked for while a wipe runs is
 * refused (`StoreResetError`), not queued: a note save started before "Delete everything" must fail,
 * never reopen the file mid-delete or write into the fresh store after it.
 */
export class StoreResetError extends Error {
  constructor() {
    super('the store is being deleted');
    this.name = 'StoreResetError';
  }
}

export interface SharedStore {
  open(): Promise<RosterStore>;
  wipe(): Promise<void>;
}

export function sharedStore(
  openStore: () => Promise<RosterStore>,
  wipeStore: (store?: RosterStore) => Promise<void>,
): SharedStore {
  let pending: Promise<RosterStore> | undefined;
  // The last wipe, settled or not; a second wipe waits for it. Its failure is the wipe caller's.
  let wiping: Promise<void> = Promise.resolve();
  let wipesRunning = 0;

  const open = (): Promise<RosterStore> => {
    if (wipesRunning > 0) return Promise.reject(new StoreResetError());
    pending ??= openStore().catch((error: unknown) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };

  const wipe = (): Promise<void> => {
    // Forget the connection now, not a tick later, so an open asked for right after this queues
    // behind the wipe instead of getting the connection about to be deleted.
    const current = pending;
    pending = undefined;
    wipesRunning += 1;
    const run = wiping
      .catch(() => undefined)
      .then(async () => {
        // A store that failed to open has no connection to close; the file is still removed.
        const store = current ? await current.catch(() => undefined) : undefined;
        await wipeStore(store);
      })
      .finally(() => {
        wipesRunning -= 1;
      });
    wiping = run;
    return run;
  };

  return { open, wipe };
}
