import { defaultDatabaseDirectory, deleteDatabaseAsync, openDatabaseAsync } from 'expo-sqlite';
import { protectDirectory } from '../../modules/foundation-models/src/local-store';
import { expoSqliteDriver } from './expo-sqlite-driver';
import { openRosterStore, type RosterStore, type StoreOptions } from './roster-store';

/**
 * The phone's roster store (goodparts-82q): one SQLite file in a directory of its own under the
 * app's Documents, which the native side excludes from backup and stamps with the data-protection
 * class before the database is opened. Nothing in it is sent anywhere.
 */
export const STORE_DIRECTORY = `${defaultDatabaseDirectory}/roster-protected`;
export const DATABASE_NAME = 'roster.db';

export class LocalStoreProtectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LocalStoreProtectionError';
  }
}

/** Protects the directory, then opens and migrates the store inside it. */
export async function openLocalStore(options: StoreOptions = {}): Promise<RosterStore> {
  const status = await protectDirectory(STORE_DIRECTORY);
  if (!status.excludedFromBackup) {
    throw new LocalStoreProtectionError('the roster store directory could not be excluded from backup; refusing to open it');
  }
  const db = await openDatabaseAsync(DATABASE_NAME, { useNewConnection: false }, STORE_DIRECTORY);
  return openRosterStore(expoSqliteDriver(db), options);
}

/**
 * Delete-account: closes the open store, when the caller has one, then removes the database file
 * (and its journal) from the protected directory. Deleting under an open connection would leave
 * the WAL and a handle to a file that is gone.
 */
export async function wipeLocalStore(store?: RosterStore): Promise<void> {
  await store?.close();
  try {
    await deleteDatabaseAsync(DATABASE_NAME, STORE_DIRECTORY);
  } catch (error) {
    // expo-sqlite reports a file that was never created as "Database <name> not found" on both
    // platforms; there is nothing to wipe on such an install. Anything else is a real failure.
    if (!/not found/i.test(String(error))) throw error;
  }
}
