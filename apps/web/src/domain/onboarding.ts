import type { Account, Budget, Transaction } from '../db/repositories/types';

export function isFreshLedger(
  accounts: Account[],
  transactions: Transaction[],
  budgets: Budget[],
): boolean {
  return transactions.length === 0 && budgets.length === 0 && accounts.length <= 1;
}

export function splitStarterBudget(
  totalCentavos: number,
): Array<{ categoryId: string; amount: number }> {
  const total = Number.isFinite(totalCentavos) ? Math.max(0, Math.trunc(totalCentavos)) : 0;
  const bills = Math.floor((total * 30) / 100);
  const shopping = Math.floor((total * 20) / 100);
  const food = total - bills - shopping;
  return [
    { categoryId: 'cat-food', amount: food },
    { categoryId: 'cat-bills', amount: bills },
    { categoryId: 'cat-shopping', amount: shopping },
  ];
}

export function parsePesoInputToCentavos(raw: string): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const cleaned = trimmed.replace(/^(?:₱|php)/i, '').replace(/[\s,]/g, '');
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(cleaned)) return null;
  const [wholePart = '0', fracPart = ''] = cleaned.split('.');
  const whole = parseInt(wholePart === '' ? '0' : wholePart, 10);
  const frac = parseInt(fracPart.padEnd(2, '0') || '0', 10);
  const centavos = whole * 100 + frac;
  return Number.isSafeInteger(centavos) ? centavos : null;
}
