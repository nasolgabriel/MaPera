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

function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readLockSettings(): LockSettings | null {
  const raw = store()?.getItem(STORAGE_KEY);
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
  try {
    store()?.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    return;
  }
}

export function clearLockSettings(): void {
  try {
    store()?.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
}

export function isDbEncrypted(): boolean {
  try {
    return store()?.getItem(DB_ENCRYPTED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markDbEncrypted(): void {
  try {
    store()?.setItem(DB_ENCRYPTED_KEY, 'true');
  } catch {
    return;
  }
}

export function readParkedDbKey(): string | null {
  try {
    return store()?.getItem(PARKED_DB_KEY) ?? null;
  } catch {
    return null;
  }
}

export function writeParkedDbKey(key: string): void {
  try {
    store()?.setItem(PARKED_DB_KEY, key);
  } catch {
    return;
  }
}

export function clearParkedDbKey(): void {
  try {
    store()?.removeItem(PARKED_DB_KEY);
  } catch {
    return;
  }
}
