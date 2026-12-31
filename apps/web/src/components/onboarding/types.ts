import type { Account } from '../../db/repositories/types';
import type { ThemePreference } from '../../theme/tokens';

export type PresetKey = 'gcash' | 'maya' | 'bank' | 'mp2';

export interface PresetAccountDef {
  key: PresetKey;
  id: string;
  name: string;
  type: 'ewallet' | 'bank' | 'investment';
  essence_color: string;
  bucketLabel: string;
}

export interface CustomWalletDraft {
  id: string;
  name: string;
  type: 'ewallet' | 'bank' | 'cash' | 'investment';
  essence_color: string;
  input: string;
}

export interface CreditCardDraft {
  id: string;
  name: string;
  essence_color: string;
  sheen_color: string;
  credit_limit: number | null;
  points_rate: number | null;
  preset_id: string | null;
  reward_config: string | null;
  summary: string;
}

export const PRESET_ACCOUNTS: readonly PresetAccountDef[] = [
  { key: 'gcash', id: 'acc-gcash', name: 'GCash', type: 'ewallet', essence_color: '#1E3A6E', bucketLabel: 'Savings' },
  { key: 'maya', id: 'acc-maya', name: 'Maya', type: 'ewallet', essence_color: '#0D7A3F', bucketLabel: 'Savings' },
  { key: 'bank', id: 'acc-bank', name: 'BPI', type: 'bank', essence_color: '#B3282D', bucketLabel: 'Savings' },
  { key: 'mp2', id: 'acc-mp2', name: 'MP2 Pag-IBIG', type: 'investment', essence_color: '#7A3FD0', bucketLabel: 'Savings' },
];

export const CUSTOM_TYPES: ReadonlyArray<{ value: CustomWalletDraft['type']; label: string }> = [
  { value: 'ewallet', label: 'E-wallet' },
  { value: 'bank', label: 'Bank' },
  { value: 'cash', label: 'Cash' },
  { value: 'investment', label: 'Invest' },
];

export const QUICK_BUDGET_PESOS = [10000, 15000, 25000, 40000] as const;

export const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function accountTypeIcon(type: Account['type']): string {
  if (type === 'bank') return 'bank';
  if (type === 'investment') return 'trending';
  return 'wallet';
}