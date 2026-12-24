import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import { changeDbSecret, createCapacitorDriver, encryptionSupported } from './drivers/capacitorDriver';
import { clearParkedDbKey, isDbEncrypted, markDbEncrypted, readParkedDbKey } from '../lock/lockSettings';
import { isDemoSeed } from '../onboarding/onboardingSettings';
import type { SqlDriver } from './driver';
import { createAccountsRepo } from './repositories/accountsRepo';
import { seedStarterDefaults } from './starterSeed';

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

export function getDb(): Promise<SqlDriver> {
  if (!dbPromise) dbPromise = init();
  return dbPromise;
}

async function init(): Promise<SqlDriver> {
  await initWebStoreIfNeeded();
  const encrypted = isDbEncrypted();
  const secret =
    dbKey === null && !encrypted ? null : { key: dbKey, encryptExisting: !encrypted };
  const db = await createCapacitorDriver(secret);
  const accounts = await createAccountsRepo(db).list();

  if (import.meta.env.DEV && isDemoSeed()) {
    const { applyDemoSeed } = await import('./seed');
    await applyDemoSeed(db, accounts.length === 0);
  } else if (accounts.length === 0) {
    await seedStarterDefaults(db);
  }
  return db;
}

async function initWebStoreIfNeeded(): Promise<void> {
  if (import.meta.env.MODE === 'android' || Capacitor.getPlatform() !== 'web') return;
  const { defineCustomElements } = await import('jeep-sqlite/loader');
  defineCustomElements(window);
  if (!document.querySelector('jeep-sqlite')) {
    document.body.appendChild(document.createElement('jeep-sqlite'));
  }
  await customElements.whenDefined('jeep-sqlite');
  await new SQLiteConnection(CapacitorSQLite).initWebStore();
}
