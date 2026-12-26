import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { getAppliedSchemaVersion, runMigrations } from './migrations';
import { CREATE_TABLES_SQL, SCHEMA_VERSION } from './schema';

async function createRawV1Driver(): Promise<SqlDriver> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run('PRAGMA foreign_keys = ON;');
  db.run(CREATE_TABLES_SQL);

  return {
    async run(sql: string, params: unknown[] = []) {
      db.run(sql, params as (string | number | null)[]);
    },
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const stmt = db.prepare(sql);
      stmt.bind(params as (string | number | null)[]);
      const rows: T[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject() as T);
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
}

describe('schema migrations (v1 -> v2)', () => {
  it('deduplicates legacy duplicate caps & investment snapshots, creates all 6 indexes, and is idempotent', async () => {
    const db = await createRawV1Driver();
    expect(await getAppliedSchemaVersion(db)).toBe(1);

    await db.run(
      `INSERT INTO accounts (id, name, type, starting_balance, essence_color, archived)
       VALUES ('acc-mp2', 'MP2', 'investment', 0, '#7A3FD0', 0)`,
    );
    await db.run(
      `INSERT INTO categories (id, name, icon, kind, sort_order)
       VALUES ('cat-food', 'Food', 'utensils', 'expense', 0)`,
    );

    // Insert legacy duplicate (category_id, month) budgets and (account_id, month) investment values
    await db.run(
      `INSERT INTO budgets (id, category_id, month, cap_amount) VALUES ('b-old', 'cat-food', '2026-07', 400000)`,
    );
    await db.run(
      `INSERT INTO budgets (id, category_id, month, cap_amount) VALUES ('b-latest', 'cat-food', '2026-07', 550000)`,
    );
    await db.run(
      `INSERT INTO investment_values (id, account_id, month, value) VALUES ('iv-old', 'acc-mp2', '2026-07', 1200000)`,
    );
    await db.run(
      `INSERT INTO investment_values (id, account_id, month, value) VALUES ('iv-latest', 'acc-mp2', '2026-07', 1350000)`,
    );

    const version = await runMigrations(db);
    expect(version).toBe(SCHEMA_VERSION);
    expect(await getAppliedSchemaVersion(db)).toBe(2);

    const budgets = await db.query<{ id: string; cap_amount: number }>('SELECT id, cap_amount FROM budgets');
    expect(budgets).toEqual([{ id: 'b-latest', cap_amount: 550000 }]);

    const inv = await db.query<{ id: string; value: number }>('SELECT id, value FROM investment_values');
    expect(inv).toEqual([{ id: 'iv-latest', value: 1350000 }]);

    const indexes = await db.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name",
    );
    expect(indexes.map((i) => i.name)).toEqual([
      'idx_budgets_category_month',
      'idx_discount_logs_txn',
      'idx_investment_values_account_month',
      'idx_sweeps_txn',
      'idx_transactions_account',
      'idx_transactions_date',
      'idx_transactions_to_account',
    ]);

    // Enforces UNIQUE constraints going forward
    await expect(
      db.run(
        `INSERT INTO budgets (id, category_id, month, cap_amount) VALUES ('b-dup', 'cat-food', '2026-07', 600000)`,
      ),
    ).rejects.toThrow();

    // Idempotent on second run
    expect(await runMigrations(db)).toBe(2);
  });
});
