import { runInTransaction, type SqlDriver } from './driver';
import { SCHEMA_VERSION } from './schema';

export interface Migration {
  version: number;
  name: string;
  up: (db: SqlDriver) => Promise<void>;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 2,
    name: 'deduplicate_caps_and_add_indexes',
    async up(db) {
      const budgetRows = await db.query<{ id: string; category_id: string; month: string }>(
        'SELECT id, category_id, month FROM budgets ORDER BY rowid DESC',
      );
      const seenBudgets = new Set<string>();
      for (const row of budgetRows) {
        const key = `${row.category_id}\0${row.month}`;
        if (seenBudgets.has(key)) {
          await db.run('DELETE FROM budgets WHERE id = ?', [row.id]);
        } else {
          seenBudgets.add(key);
        }
      }

      const invRows = await db.query<{ id: string; account_id: string; month: string }>(
        'SELECT id, account_id, month FROM investment_values ORDER BY rowid DESC',
      );
      const seenInv = new Set<string>();
      for (const row of invRows) {
        const key = `${row.account_id}\0${row.month}`;
        if (seenInv.has(key)) {
          await db.run('DELETE FROM investment_values WHERE id = ?', [row.id]);
        } else {
          seenInv.add(key);
        }
      }

      await db.run(
        'CREATE INDEX IF NOT EXISTS idx_transactions_account ON transactions(account_id)',
      );
      await db.run(
        'CREATE INDEX IF NOT EXISTS idx_transactions_to_account ON transactions(to_account_id)',
      );
      await db.run(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_category_month ON budgets(category_id, month)',
      );
      await db.run(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_investment_values_account_month ON investment_values(account_id, month)',
      );
      await db.run(
        'CREATE INDEX IF NOT EXISTS idx_discount_logs_txn ON discount_logs(transaction_id)',
      );
      await db.run('CREATE INDEX IF NOT EXISTS idx_sweeps_txn ON sweeps(transaction_id)');
    },
  },
];

export async function getAppliedSchemaVersion(db: SqlDriver): Promise<number> {
  await db.run(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL)',
  );
  const rows = await db.query<{ version: number | null }>(
    'SELECT MAX(version) AS version FROM schema_migrations',
  );
  const v = rows[0]?.version;
  return typeof v === 'number' && v >= 1 ? v : 1;
}

export async function runMigrations(db: SqlDriver): Promise<number> {
  const current = await getAppliedSchemaVersion(db);
  if (current >= SCHEMA_VERSION) return current;

  const pending = MIGRATIONS.filter((m) => m.version > current).sort(
    (a, b) => a.version - b.version,
  );
  let latest = current;
  for (const migration of pending) {
    await runInTransaction(db, async () => {
      await migration.up(db);
      await db.run('INSERT INTO schema_migrations (version, name) VALUES (?, ?)', [
        migration.version,
        migration.name,
      ]);
    });
    latest = migration.version;
  }
  return latest;
}
