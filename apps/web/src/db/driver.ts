export interface SqlDriver {
  run(sql: string, params?: unknown[]): Promise<void>;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  transaction?<T>(fn: () => Promise<T>): Promise<T>;
  close?(): Promise<void>;
}

export async function runInTransaction<T>(db: SqlDriver, fn: () => Promise<T>): Promise<T> {
  if (db.transaction) return db.transaction(fn);
  await db.run('BEGIN');
  try {
    const result = await fn();
    await db.run('COMMIT');
    return result;
  } catch (err) {
    try {
      await db.run('ROLLBACK');
    } catch {
    }
    throw err;
  }
}
