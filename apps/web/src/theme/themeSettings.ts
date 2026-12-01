import type { ThemePreference } from './tokens';

const STORAGE_KEY = 'mapera.theme.v1';

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readThemePreference(): ThemePreference {
  const raw = storage()?.getItem(STORAGE_KEY);
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  return 'system';
}

export function writeThemePreference(pref: ThemePreference): void {
  try {
    storage()?.setItem(STORAGE_KEY, pref);
  } catch {
    return;
  }
}
