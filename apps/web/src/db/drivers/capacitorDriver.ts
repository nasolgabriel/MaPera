import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import type { SqlDriver } from '../driver';
import { CREATE_TABLES_SQL } from '../schema';

const DB_NAME = 'mapera';

export interface DbSecret {
  key: string | null;
  encryptExisting: boolean;
}

export function encryptionSupported(): boolean {
  return Capacitor.getPlatform() !== 'web';
}

// Real driver for device + browser (jeep-sqlite web fallback registered in main.ts).
export async function createCapacitorDriver(secret: DbSecret | null = null): Promise<SqlDriver> {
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

  const db = await sqlite.createConnection(DB_NAME, encrypted, mode, 1, false);
  await db.open();
  await db.execute(CREATE_TABLES_SQL);

  let inTx = false;

  return {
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
        } catch {
          // Preserve the original failure when rollback also throws.
        }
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
}

export async function changeDbSecret(oldKey: string, newKey: string): Promise<void> {
  if (!encryptionSupported()) return;
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  await sqlite.changeEncryptionSecret(newKey, oldKey);
}
