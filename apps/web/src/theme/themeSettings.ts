import { readStorageItem, writeStorageItem } from '../utils/storage';
import type { ThemePreference } from './tokens';

const STORAGE_KEY = 'mapera.theme.v1';

export function readThemePreference(): ThemePreference {
  const raw = readStorageItem(STORAGE_KEY);
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  return 'system';
}

export function writeThemePreference(pref: ThemePreference): void {
  writeStorageItem(STORAGE_KEY, pref);
}
