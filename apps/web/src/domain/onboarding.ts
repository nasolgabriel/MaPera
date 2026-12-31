import type { Account, BalanceAdjustment, Budget, Transaction } from '../db/repositories/types';
import { parseMoneyToCentavos } from '../utils/moneyInput';

export function isFreshLedger(
  accounts: Account[],
  transactions: Transaction[],
  budgets: Budget[],
  balanceAdjustments: BalanceAdjustment[] = [],
): boolean {
  return (
    transactions.length === 0 &&
    budgets.length === 0 &&
    balanceAdjustments.length === 0 &&
    accounts.length <= 1
  );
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
  return parseMoneyToCentavos(raw, { allowNegative: false });
}
