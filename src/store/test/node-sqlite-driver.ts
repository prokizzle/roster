import { DatabaseSync } from 'node:sqlite';
import type { SqlDriver, SqlParam } from '../driver';

/** Test-only driver on Node's built-in SQLite, in memory. Mirrors expo-sqlite-driver.ts. */
export function nodeSqliteDriver(path = ':memory:'): SqlDriver {
  const db = new DatabaseSync(path);
  return {
    async exec(sql) {
      db.exec(sql);
    },
    async run(sql, params: readonly SqlParam[] = []) {
      db.prepare(sql).run(...params);
    },
    async all<T>(sql: string, params: readonly SqlParam[] = []) {
      return db.prepare(sql).all(...params) as T[];
    },
    async close() {
      db.close();
    },
  };
}
