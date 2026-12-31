import type { SqlDriver } from '../driver';
import type { BalanceAdjustment } from './types';

export function createBalanceAdjustmentsRepo(db: SqlDriver) {
  return {
    async create(a: BalanceAdjustment): Promise<void> {
      await db.run(
        `INSERT INTO balance_adjustments (
          id, account_id, date, previous_balance, actual_balance, delta, reason, note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          a.id,
          a.account_id,
          a.date,
          a.previous_balance,
          a.actual_balance,
          a.delta,
          a.reason,
          a.note,
        ],
      );
    },
    async getById(id: string): Promise<BalanceAdjustment | null> {
      const rows = await db.query<BalanceAdjustment>(
        'SELECT * FROM balance_adjustments WHERE id = ?',
        [id],
      );
      return rows[0] ?? null;
    },
    async list(): Promise<BalanceAdjustment[]> {
      return db.query<BalanceAdjustment>(
        'SELECT * FROM balance_adjustments ORDER BY date DESC, rowid DESC',
        [],
      );
    },
    async listByAccount(accountId: string): Promise<BalanceAdjustment[]> {
      return db.query<BalanceAdjustment>(
        'SELECT * FROM balance_adjustments WHERE account_id = ? ORDER BY date DESC, rowid DESC',
        [accountId],
      );
    },
    async remove(id: string): Promise<void> {
      await db.run('DELETE FROM balance_adjustments WHERE id = ?', [id]);
    },
  };
}
