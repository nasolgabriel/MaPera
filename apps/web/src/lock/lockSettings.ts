import { readStorageItem, removeStorageItem, writeStorageItem } from '../utils/storage';

const STORAGE_KEY = 'mapera.lock.v1';
const DB_ENCRYPTED_KEY = 'mapera.db.encrypted.v1';
const PARKED_DB_KEY = 'mapera.db.parkedKey.v1';

export interface LockSettings {
  salt: string;
  verifier: string;
  biometric: boolean;
  failedAttempts: number;
  cooldownUntil: number | null;
}

export function readLockSettings(): LockSettings | null {
  const raw = readStorageItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const s = parsed as Partial<LockSettings>;
    if (typeof s.salt !== 'string' || typeof s.verifier !== 'string') return null;
    return {
      salt: s.salt,
      verifier: s.verifier,
      biometric: s.biometric === true,
      failedAttempts: typeof s.failedAttempts === 'number' ? s.failedAttempts : 0,
      cooldownUntil: typeof s.cooldownUntil === 'number' ? s.cooldownUntil : null,
    };
  } catch {
    return null;
  }
}

export function writeLockSettings(settings: LockSettings): void {
  writeStorageItem(STORAGE_KEY, JSON.stringify(settings));
}

export function clearLockSettings(): void {
  removeStorageItem(STORAGE_KEY);
}

export function isDbEncrypted(): boolean {
  return readStorageItem(DB_ENCRYPTED_KEY) === 'true';
}

export function markDbEncrypted(): void {
  writeStorageItem(DB_ENCRYPTED_KEY, 'true');
}

export function readParkedDbKey(): string | null {
  return readStorageItem(PARKED_DB_KEY);
}

export function writeParkedDbKey(key: string): void {
  writeStorageItem(PARKED_DB_KEY, key);
}

export function clearParkedDbKey(): void {
  removeStorageItem(PARKED_DB_KEY);
}
