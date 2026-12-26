function getLocalStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readStorageItem(key: string): string | null {
  try {
    return getLocalStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStorageItem(key: string, value: string): void {
  try {
    getLocalStorage()?.setItem(key, value);
  } catch {
    return;
  }
}

export function removeStorageItem(key: string): void {
  try {
    getLocalStorage()?.removeItem(key);
  } catch {
    return;
  }
}
