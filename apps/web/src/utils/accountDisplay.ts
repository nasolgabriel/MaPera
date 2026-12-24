import type { Account } from '../db/repositories/types';

export const ACCOUNT_TYPE_LABEL: Record<Account['type'], string> = {
  cash: 'Cash',
  ewallet: 'E-wallet',
  bank: 'Bank',
  investment: 'Investment',
  credit_card: 'Credit card',
};

export const ACCOUNT_TYPE_SHORT: Record<Account['type'], string> = {
  cash: 'Cash',
  ewallet: 'E-wallet',
  bank: 'Bank',
  investment: 'Invest',
  credit_card: 'Card',
};

export function accountInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}
