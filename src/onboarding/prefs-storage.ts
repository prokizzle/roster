import { SQLiteStorage } from 'expo-sqlite/kv-store';
import type { PrefsStorage } from './prefs';

/** The phone's prefs file. Native only; tests pass an in-memory PrefsStorage instead. */
let instance: SQLiteStorage | undefined;
export function prefsStorage(): PrefsStorage {
  instance ??= new SQLiteStorage('roster-prefs.db');
  return instance;
}
