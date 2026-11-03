import { beforeEach, describe, expect, it, vi } from 'vitest';

const sqlite = vi.hoisted(() => {
  const db = { execAsync: vi.fn(async () => {}), runAsync: vi.fn(async () => ({})), getAllAsync: vi.fn(async () => [{ user_version: 1 }]), closeAsync: vi.fn(async () => {}) };
  return { db, openDatabaseAsync: vi.fn(async () => db), deleteDatabaseAsync: vi.fn(async () => {}), defaultDatabaseDirectory: '/data/Documents/SQLite' };
});
vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: sqlite.openDatabaseAsync,
  deleteDatabaseAsync: sqlite.deleteDatabaseAsync,
  defaultDatabaseDirectory: sqlite.defaultDatabaseDirectory,
}));
type ProtectResult = { excludedFromBackup: boolean; protection: string | null };
const native = vi.hoisted(() => ({
  protectDirectory: vi.fn(async (): Promise<ProtectResult> => ({ excludedFromBackup: true, protection: 'NSFileProtectionCompleteUntilFirstUserAuthentication' })),
}));
vi.mock('../../modules/foundation-models/src/local-store', () => native);

import { DATABASE_NAME, openLocalStore, STORE_DIRECTORY, wipeLocalStore } from './local-store';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('openLocalStore', () => {
  it('protects the directory before opening the database inside it', async () => {
    const order: string[] = [];
    native.protectDirectory.mockImplementationOnce(async () => { order.push('protect'); return { excludedFromBackup: true, protection: null }; });
    sqlite.openDatabaseAsync.mockImplementationOnce(async () => { order.push('open'); return sqlite.db; });
    const store = await openLocalStore();
    expect(order).toEqual(['protect', 'open']);
    expect(native.protectDirectory).toHaveBeenCalledWith(STORE_DIRECTORY);
    expect(sqlite.openDatabaseAsync).toHaveBeenCalledWith(DATABASE_NAME, expect.anything(), STORE_DIRECTORY);
    expect(STORE_DIRECTORY).toBe('/data/Documents/SQLite/roster-protected');
    await store.close();
    expect(sqlite.db.closeAsync).toHaveBeenCalled();
  });

  it('refuses to open when the directory could not be excluded from backup', async () => {
    native.protectDirectory.mockResolvedValueOnce({ excludedFromBackup: false, protection: null });
    await expect(openLocalStore()).rejects.toThrow(/backup/);
    expect(sqlite.openDatabaseAsync).not.toHaveBeenCalled();
  });
});

describe('wipeLocalStore', () => {
  it('deletes the database file from the protected directory', async () => {
    await wipeLocalStore();
    expect(sqlite.deleteDatabaseAsync).toHaveBeenCalledWith(DATABASE_NAME, STORE_DIRECTORY);
  });

  it('is a no-op when the database was never created, and rethrows anything else', async () => {
    sqlite.deleteDatabaseAsync.mockRejectedValueOnce(new Error('Database roster.db not found'));
    await expect(wipeLocalStore()).resolves.toBeUndefined();
    sqlite.deleteDatabaseAsync.mockRejectedValueOnce(new Error('Unable to delete database roster.db that is currently open'));
    await expect(wipeLocalStore()).rejects.toThrow(/currently open/);
  });

  it('closes the open store before deleting its file', async () => {
    const order: string[] = [];
    sqlite.db.closeAsync.mockImplementationOnce(async () => { order.push('close'); });
    sqlite.deleteDatabaseAsync.mockImplementationOnce(async () => { order.push('delete'); });
    const store = await openLocalStore();
    await wipeLocalStore(store);
    expect(order).toEqual(['close', 'delete']);
  });
});
