// App-level SQLite bootstrap. One shared connection for the whole app, opened
// lazily so a DB problem can never block the UI from mounting (see main.ts).
// Tests never import this — they build their own in-memory driver (sqljsDriver).
import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import { changeDbSecret, createCapacitorDriver, encryptionSupported } from './drivers/capacitorDriver';
import { clearParkedDbKey, isDbEncrypted, markDbEncrypted, readParkedDbKey } from '../lock/lockSettings';
import type { SqlDriver } from './driver';
import { createAccountsRepo } from './repositories/accountsRepo';
import { createBudgetsRepo } from './repositories/budgetsRepo';
import { createGoalsRepo } from './repositories/goalsRepo';
import { createInvestmentValuesRepo } from './repositories/investmentValuesRepo';
import { createRecurringRepo } from './repositories/recurringRepo';
import { createSavedItemsRepo } from './repositories/savedItemsRepo';
import { createSplitPresetsRepo } from './repositories/splitPresetsRepo';
import { createTransactionsRepo } from './repositories/transactionsRepo';
import { seed, seedBudgets, seedCreditCard, seedDailySpend, seedHistory, seedInvestments, seedRecurring, seedSavedItems, seedSavings, seedSplitPresets, seedStarterDefaults } from './seed';

let dbPromise: Promise<SqlDriver> | null = null;
let dbKey: string | null = null;

export function setDbKey(key: string | null): void {
  dbKey = key;
}

export function hasDbKey(): boolean {
  return dbKey !== null;
}

export async function encryptDatabase(key: string): Promise<void> {
  if (!encryptionSupported()) return;
  const parked = readParkedDbKey();
  if (isDbEncrypted() && parked !== null) {
    await rekeyDatabase(parked, key);
    clearParkedDbKey();
    return;
  }
  await closeDb();
  dbKey = key;
  await getDb();
  markDbEncrypted();
}

export async function rekeyDatabase(oldKey: string, newKey: string): Promise<void> {
  if (!encryptionSupported()) return;
  await closeDb();
  await changeDbSecret(oldKey, newKey);
  dbKey = newKey;
}

export async function closeDb(): Promise<void> {
  if (!dbPromise) return;
  const open = dbPromise;
  dbPromise = null;
  try {
    await (await open).close?.();
  } catch {
    return;
  }
}

/** Lazily open (and first-run seed) the app database. Idempotent. */
export function getDb(): Promise<SqlDriver> {
  if (!dbPromise) dbPromise = init();
  return dbPromise;
}

function wantsDemoSeed(): boolean {
  return (
    import.meta.env.DEV &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('seed') === 'demo'
  );
}

async function init(): Promise<SqlDriver> {
  await initWebStoreIfNeeded();
  const encrypted = isDbEncrypted();
  const secret =
    dbKey === null && !encrypted ? null : { key: dbKey, encryptExisting: !encrypted };
  const db = await createCapacitorDriver(secret);
  const demo = wantsDemoSeed();
  const accounts = await createAccountsRepo(db).list();
  if (accounts.length === 0) {
    if (demo) {
      await seed(db);
    } else {
      await seedStarterDefaults(db);
      return db;
    }
  } else if (demo) {
    if ((await createBudgetsRepo(db).list()).length === 0) {
      await seedBudgets(db);
    }
    if ((await createSplitPresetsRepo(db).list()).length === 0) {
      await seedSplitPresets(db);
    }
    if ((await createSavedItemsRepo(db).list()).length === 0) {
      await seedSavedItems(db);
    }
  }
  if (demo) {
    if ((await createTransactionsRepo(db).getById('txn-daily-01')) === null) {
      await seedDailySpend(db);
    }
    if ((await createGoalsRepo(db).list()).length === 0) {
      await seedSavings(db);
    }
    if ((await createInvestmentValuesRepo(db).list()).length === 0) {
      await seedInvestments(db);
    }
    if ((await createRecurringRepo(db).list()).length === 0) {
      await seedRecurring(db);
    }
    if ((await createTransactionsRepo(db).getById('txn-h-2026-02-inc')) === null) {
      await seedHistory(db);
    }
    await seedCreditCard(db);
  }
  return db;
}

// Web has no native SQLite: @capacitor-community/sqlite is backed by jeep-sqlite,
// which stores data in IndexedDB and loads sql-wasm.wasm from /assets/. Native
// (Android) skips this entirely. Runs off the mount path, so a hang here degrades
// gracefully to "no data" instead of a blank screen.
async function initWebStoreIfNeeded(): Promise<void> {
  if (Capacitor.getPlatform() !== 'web') return;
  // jeep-sqlite is a Stencil component: importing the package does NOT register the
  // custom element — its lazy loader must be invoked, or whenDefined() waits forever.
  const { defineCustomElements } = await import('jeep-sqlite/loader');
  defineCustomElements(window);
  if (!document.querySelector('jeep-sqlite')) {
    document.body.appendChild(document.createElement('jeep-sqlite'));
  }
  await customElements.whenDefined('jeep-sqlite');
  await new SQLiteConnection(CapacitorSQLite).initWebStore();
}
