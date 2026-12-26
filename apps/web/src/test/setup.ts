import { afterEach } from 'vitest';
import { enableAutoUnmount } from '@vue/test-utils';
import { disposePinia, getActivePinia, setActivePinia } from 'pinia';

afterEach(() => {
  const pinia = getActivePinia();
  if (pinia) {
    disposePinia(pinia);
    setActivePinia(undefined);
  }
});

enableAutoUnmount(afterEach);

if (typeof window !== 'undefined') {
  window.scrollTo = () => {};
}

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

const storageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const hasStorage = Boolean(
  storageDesc &&
    'value' in storageDesc &&
    typeof (storageDesc.value as Storage | undefined)?.clear === 'function',
);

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
