import type { SqlDriver } from '../driver';
import type { Account } from './types';

type Row = Omit<Account, 'archived'> & { archived: number };

export const DUPLICATE_ACCOUNT_ERROR = 'An account with this name already exists.';

export function normalizeAccountName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function toAccount(row: Row): Account {
  return {
    ...row,
    archived: !!row.archived,
    sheen_color: row.sheen_color ?? null,
    reward_config: row.reward_config ?? null,
  };
}

async function assertUniqueActiveName(db: SqlDriver, account: Account): Promise<void> {
  if (account.archived) return;
  const normalized = normalizeAccountName(account.name);
  if (normalized === '') return;
  const rows = await db.query<{ id: string; name: string }>(
    'SELECT id, name FROM accounts WHERE archived = 0 AND id != ?',
    [account.id],
  );
  if (rows.some((r) => normalizeAccountName(r.name) === normalized)) {
    throw new Error(DUPLICATE_ACCOUNT_ERROR);
  }
}

export function createAccountsRepo(db: SqlDriver) {
  return {
    async create(a: Account, opts?: { skipUniqueCheck?: boolean }): Promise<void> {
      if (!opts?.skipUniqueCheck) {
        await assertUniqueActiveName(db, a);
      }
      await db.run(
        `INSERT INTO accounts (id, name, type, starting_balance, essence_color, archived, credit_limit, statement_day, due_day, points_rate, sheen_color, reward_config)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          a.id,
          a.name,
          a.type,
          a.starting_balance,
          a.essence_color,
          a.archived ? 1 : 0,
          a.credit_limit,
          a.statement_day,
          a.due_day,
          a.points_rate,
          a.sheen_color ?? null,
          a.reward_config ?? null,
        ],
      );
    },
    async getById(id: string): Promise<Account | null> {
      const rows = await db.query<Row>('SELECT * FROM accounts WHERE id = ?', [id]);
      return rows[0] ? toAccount(rows[0]) : null;
    },
    async list(): Promise<Account[]> {
      const rows = await db.query<Row>('SELECT * FROM accounts ORDER BY name');
      return rows.map(toAccount);
    },
    async update(a: Account, opts?: { skipUniqueCheck?: boolean }): Promise<void> {
      if (!opts?.skipUniqueCheck) {
        await assertUniqueActiveName(db, a);
      }
      await db.run(
        `UPDATE accounts SET name = ?, type = ?, starting_balance = ?, essence_color = ?, archived = ?,
         credit_limit = ?, statement_day = ?, due_day = ?, points_rate = ?, sheen_color = ?, reward_config = ? WHERE id = ?`,
        [
          a.name,
          a.type,
          a.starting_balance,
          a.essence_color,
          a.archived ? 1 : 0,
          a.credit_limit,
          a.statement_day,
          a.due_day,
          a.points_rate,
          a.sheen_color ?? null,
          a.reward_config ?? null,
          a.id,
        ],
      );
    },
    async remove(id: string): Promise<void> {
      await db.run('DELETE FROM accounts WHERE id = ?', [id]);
    },
  };
}
