import initSqlJs, { type Database } from 'sql.js';
import type { SqlDriver } from '../driver';
import { runMigrations } from '../migrations';
import { CREATE_TABLES_SQL } from '../schema';

export async function createSqlJsDriver(): Promise<SqlDriver> {
  const SQL = await initSqlJs();
  const db: Database = new SQL.Database();
  db.run('PRAGMA foreign_keys = ON;');
  db.run(CREATE_TABLES_SQL);

  const driver: SqlDriver = {
    async run(sql: string, params: unknown[] = []) {
      db.run(sql, params as (string | number | null)[]);
    },
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const stmt = db.prepare(sql);
      stmt.bind(params as (string | number | null)[]);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
      stmt.free();
      return rows;
    },
    async transaction<T>(fn: () => Promise<T>): Promise<T> {
      db.run('BEGIN');
      try {
        const result = await fn();
        db.run('COMMIT');
        return result;
      } catch (err) {
        try {
          db.run('ROLLBACK');
        } catch {}
        throw err;
      }
    },
  };

  await runMigrations(driver);
  return driver;
}
