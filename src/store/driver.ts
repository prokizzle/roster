/**
 * The SQL seam the store writes through (goodparts-82q). expo-sqlite implements it on the phone
 * (expo-sqlite-driver.ts); node:sqlite implements it in tests (test/node-sqlite-driver.ts), so
 * every query runs against a real SQLite in both places. Parameters are positional (`?`).
 */
export type SqlParam = string | number | null;

export interface SqlDriver {
  /** One or more statements with no parameters: schema and pragmas. */
  exec(sql: string): Promise<void>;
  run(sql: string, params?: readonly SqlParam[]): Promise<void>;
  all<T>(sql: string, params?: readonly SqlParam[]): Promise<T[]>;
  close(): Promise<void>;
}
