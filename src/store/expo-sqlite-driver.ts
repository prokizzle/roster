import type { SQLiteDatabase } from 'expo-sqlite';
import type { SqlDriver, SqlParam } from './driver';

/** The SqlDriver over an open expo-sqlite database. */
export function expoSqliteDriver(db: SQLiteDatabase): SqlDriver {
  return {
    exec: (sql) => db.execAsync(sql),
    async run(sql, params: readonly SqlParam[] = []) {
      await db.runAsync(sql, [...params]);
    },
    all<T>(sql: string, params: readonly SqlParam[] = []) {
      return db.getAllAsync<T>(sql, [...params]);
    },
    close: () => db.closeAsync(),
  };
}
