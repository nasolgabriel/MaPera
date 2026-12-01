// Node 25+ exposes an unusable globalThis.localStorage stub unless --localstorage-file
// is passed, shadowing jsdom's Storage. Provide a spec-compliant in-memory Storage in tests.
function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string) {
      data.set(String(key), String(value));
    },
    removeItem(key: string) {
      data.delete(key);
    },
    clear() {
      data.clear();
    },
  };
}

let hasStorage = false;
try {
  hasStorage = typeof globalThis.localStorage?.clear === 'function';
} catch {
  hasStorage = false;
}

if (!hasStorage) {
  const mem = createMemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: mem,
    configurable: true,
    writable: true,
  });
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'localStorage', {
      value: mem,
      configurable: true,
      writable: true,
    });
  }
}
