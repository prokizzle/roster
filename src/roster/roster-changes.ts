import { useSyncExternalStore } from 'react';

/**
 * A count of the roster writes made in this session: a rename, a pick, and each undo
 * (goodparts-5jwk). Extraction has its own count (`extractedRuns`); this one tells a mounted
 * Episode tab that the cast may now have the nickname it was waiting for.
 */
export interface RosterChanges {
  getVersion(): number;
  subscribe(listener: () => void): () => void;
  bump(): void;
}

export function createRosterChanges(): RosterChanges {
  let version = 0;
  const listeners = new Set<() => void>();
  return {
    getVersion: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    bump() {
      version += 1;
      for (const listener of listeners) listener();
    },
  };
}

/** The app's one count, shared by the Roster and Episode tabs. */
export const appRosterChanges = createRosterChanges();

export function useRosterVersion(changes: RosterChanges = appRosterChanges): number {
  return useSyncExternalStore(changes.subscribe, changes.getVersion);
}
