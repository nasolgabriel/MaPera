import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { getAppliedSchemaVersion, MIGRATIONS, runMigrations } from './migrations';
import { CREATE_TABLES_SQL, SCHEMA_VERSION } from './schema';

const RAW_V1_CREATE_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('cash','ewallet','bank','investment','credit_card')),
  starting_balance INTEGER NOT NULL DEFAULT 0,
  essence_color TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  credit_limit INTEGER,
  statement_day INTEGER,
  due_day INTEGER,
  points_rate INTEGER
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense','income')),
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS recurring (
  id TEXT PRIMARY KEY,
  template TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('subscription','loan','bill','transfer')),
  frequency TEXT NOT NULL CHECK (frequency IN ('monthly','custom')),
  next_due TEXT NOT NULL,
  auto_post INTEGER NOT NULL DEFAULT 0,
  remaining_payments INTEGER
);

CREATE TABLE IF NOT EXISTS saved_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  usual_price INTEGER NOT NULL,
  last_price INTEGER,
  category_id TEXT REFERENCES categories(id),
  kind TEXT NOT NULL CHECK (kind IN ('expense','income')),
  use_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  amount INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense','income','transfer')),
  account_id TEXT NOT NULL REFERENCES accounts(id),
  to_account_id TEXT REFERENCES accounts(id),
  category_id TEXT REFERENCES categories(id),
  date TEXT NOT NULL,
  note TEXT,
  discount_rule_id TEXT,
  recurring_id TEXT REFERENCES recurring(id),
  saved_item_id TEXT REFERENCES saved_items(id)
);

CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id),
  month TEXT NOT NULL,
  cap_amount INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  target_amount INTEGER NOT NULL,
  deadline TEXT,
  account_id TEXT REFERENCES accounts(id),
  saved_amount INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS saving_periods (
  period TEXT PRIMARY KEY,
  saved_amount INTEGER NOT NULL,
  income_amount INTEGER NOT NULL,
  rate REAL,
  streak_counted INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS split_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  buckets TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS investment_values (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  month TEXT NOT NULL,
  value INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS discount_logs (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL REFERENCES transactions(id),
  base_amount INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sweeps (
  id TEXT PRIMARY KEY,
  month TEXT NOT NULL UNIQUE,
  transaction_id TEXT NOT NULL REFERENCES transactions(id)
);

CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date DESC);
`;

async function wrapSqlJs(schemaSql: string): Promise<SqlDriver> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run('PRAGMA foreign_keys = ON;');
  db.run(schemaSql);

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

async function createRawV1Driver(): Promise<SqlDriver> {
  return wrapSqlJs(RAW_V1_CREATE_TABLES_SQL);
}

async function createRawV2Driver(): Promise<SqlDriver> {
  const db = await createRawV1Driver();
  const v2 = MIGRATIONS.find((m) => m.version === 2);
  if (!v2) throw new Error('Expected v2 migration');
  await getAppliedSchemaVersion(db);
  await v2.up(db);
  await db.run('INSERT INTO schema_migrations (version, name) VALUES (?, ?)', [
    v2.version,
    v2.name,
  ]);
  return db;
}

describe('schema migrations (v1 -> v2 -> v3 -> v4)', () => {
  it('upgrades raw v1 schema through v2 -> v3 -> v4, deduplicates legacy caps & snapshots, creates all indexes, and is idempotent', async () => {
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

    expect(SCHEMA_VERSION).toBe(4);
    const version = await runMigrations(db);
    expect(version).toBe(SCHEMA_VERSION);
    expect(await getAppliedSchemaVersion(db)).toBe(4);

    const budgets = await db.query<{ id: string; cap_amount: number }>('SELECT id, cap_amount FROM budgets');
    expect(budgets).toEqual([{ id: 'b-latest', cap_amount: 550000 }]);

    const inv = await db.query<{ id: string; value: number }>('SELECT id, value FROM investment_values');
    expect(inv).toEqual([{ id: 'iv-latest', value: 1350000 }]);

    const indexes = await db.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name",
    );
    expect(indexes.map((i) => i.name)).toEqual([
      'idx_balance_adjustments_account_date',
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

    const cols = await db.query<{ name: string }>('PRAGMA table_info(accounts)');
    expect(cols.map((c) => c.name)).toEqual(
      expect.arrayContaining(['sheen_color', 'reward_config']),
    );

    // Idempotent on second run
    expect(await runMigrations(db)).toBe(4);
  });

  it('migrates raw pre-v3 accounts table (without sheen_color or reward_config) while preserving rows, balances, and transactions', async () => {
    const db = await createRawV2Driver();
    expect(await getAppliedSchemaVersion(db)).toBe(2);

    const preCols = (await db.query<{ name: string }>('PRAGMA table_info(accounts)')).map(
      (c) => c.name,
    );
    expect(preCols).not.toContain('sheen_color');
    expect(preCols).not.toContain('reward_config');

    await db.run(
      `INSERT INTO accounts (id, name, type, starting_balance, essence_color, archived, credit_limit, statement_day, due_day, points_rate)
       VALUES ('acc-cc', 'RCBC Visa', 'credit_card', -450000, '#1E3A6E', 0, 5000000, 15, 5, 3600)`,
    );
    await db.run(
      `INSERT INTO accounts (id, name, type, starting_balance, essence_color, archived)
       VALUES ('acc-cash', 'Cash', 'cash', 125000, '#0D7A3F', 0)`,
    );
    await db.run(
      `INSERT INTO categories (id, name, icon, kind, sort_order)
       VALUES ('cat-food', 'Food', 'utensils', 'expense', 0)`,
    );
    await db.run(
      `INSERT INTO transactions (id, amount, kind, account_id, to_account_id, category_id, date, note)
       VALUES ('txn-1', 85000, 'expense', 'acc-cc', NULL, 'cat-food', '2026-07-10', 'Dinner')`,
    );

    const migratedVersion = await runMigrations(db);
    expect(migratedVersion).toBe(4);
    expect(await getAppliedSchemaVersion(db)).toBe(4);

    const accounts = await db.query<{
      id: string;
      name: string;
      starting_balance: number;
      credit_limit: number | null;
      statement_day: number | null;
      due_day: number | null;
      points_rate: number | null;
      sheen_color: string | null;
      reward_config: string | null;
    }>(
      'SELECT id, name, starting_balance, credit_limit, statement_day, due_day, points_rate, sheen_color, reward_config FROM accounts ORDER BY id',
    );
    expect(accounts).toEqual([
      {
        id: 'acc-cash',
        name: 'Cash',
        starting_balance: 125000,
        credit_limit: null,
        statement_day: null,
        due_day: null,
        points_rate: null,
        sheen_color: null,
        reward_config: null,
      },
      {
        id: 'acc-cc',
        name: 'RCBC Visa',
        starting_balance: -450000,
        credit_limit: 5000000,
        statement_day: 15,
        due_day: 5,
        points_rate: 3600,
        sheen_color: null,
        reward_config: null,
      },
    ]);

    const txns = await db.query<{ id: string; amount: number; account_id: string }>(
      'SELECT id, amount, account_id FROM transactions',
    );
    expect(txns).toEqual([{ id: 'txn-1', amount: 85000, account_id: 'acc-cc' }]);

    // Idempotent on subsequent runMigrations AND direct v3.up() guard
    expect(await runMigrations(db)).toBe(4);
    const v3 = MIGRATIONS.find((m) => m.version === 3)!;
    await expect(v3.up(db)).resolves.toBeUndefined();
  });

  it('is idempotent on a fresh v4 database initialized with CREATE_TABLES_SQL', async () => {
    const db = await wrapSqlJs(CREATE_TABLES_SQL);
    const cols = (await db.query<{ name: string }>('PRAGMA table_info(accounts)')).map(
      (c) => c.name,
    );
    expect(cols).toEqual(expect.arrayContaining(['sheen_color', 'reward_config']));

    const adjCols = (
      await db.query<{ name: string }>('PRAGMA table_info(balance_adjustments)')
    ).map((c) => c.name);
    expect(adjCols).toEqual(
      expect.arrayContaining([
        'id',
        'account_id',
        'date',
        'previous_balance',
        'actual_balance',
        'delta',
        'reason',
        'note',
      ]),
    );

    expect(await runMigrations(db)).toBe(4);
    expect(await getAppliedSchemaVersion(db)).toBe(4);
    expect(await runMigrations(db)).toBe(4);

    const v3 = MIGRATIONS.find((m) => m.version === 3)!;
    await expect(v3.up(db)).resolves.toBeUndefined();
    const v4 = MIGRATIONS.find((m) => m.version === 4)!;
    await expect(v4.up(db)).resolves.toBeUndefined();
  });
});
