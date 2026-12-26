import { Capacitor } from '@capacitor/core';
import type { SqlDriver } from '../driver';
import { runMigrations } from '../migrations';
import { CREATE_TABLES_SQL } from '../schema';

const DB_NAME = 'mapera';
// Keep CapacitorSQLite's internal connection version at 1; driver-agnostic upgrades run via runMigrations().
const PLUGIN_CONN_VERSION = 1;

export interface DbSecret {
  key: string | null;
  encryptExisting: boolean;
}

export function encryptionSupported(): boolean {
  return Capacitor.getPlatform() !== 'web';
}

export async function createCapacitorDriver(secret: DbSecret | null = null): Promise<SqlDriver> {
  const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite');
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const encrypted = secret !== null && encryptionSupported();

  if (encrypted && secret.encryptExisting && secret.key !== null) {
    const stored = await sqlite.isSecretStored();
    if (stored.result === true) {
      await sqlite.clearEncryptionSecret();
    }
    await sqlite.setEncryptionSecret(secret.key);
  }

  const mode = !encrypted ? 'no-encryption' : secret.encryptExisting ? 'encryption' : 'secret';

  if ((await sqlite.isConnection(DB_NAME, false)).result === true) {
    await sqlite.closeConnection(DB_NAME, false);
  }

  const db = await sqlite.createConnection(DB_NAME, encrypted, mode, PLUGIN_CONN_VERSION, false);
  await db.open();
  await db.execute(CREATE_TABLES_SQL);

  let inTx = false;

  const driver: SqlDriver = {
    async run(sql: string, params: unknown[] = []) {
      await db.run(sql, params as unknown[], !inTx);
    },
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const result = await db.query(sql, params as unknown[]);
      return (result.values ?? []) as T[];
    },
    async transaction<T>(fn: () => Promise<T>): Promise<T> {
      await db.beginTransaction();
      inTx = true;
      try {
        const result = await fn();
        await db.commitTransaction();
        return result;
      } catch (err) {
        try {
          await db.rollbackTransaction();
        } catch {}
        throw err;
      } finally {
        inTx = false;
      }
    },
    async close() {
      await db.close();
      await sqlite.closeConnection(DB_NAME, false);
    },
  };

  await runMigrations(driver);
  return driver;
}

export async function changeDbSecret(oldKey: string, newKey: string): Promise<void> {
  if (!encryptionSupported()) return;
  const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite');
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  await sqlite.changeEncryptionSecret(newKey, oldKey);
}
