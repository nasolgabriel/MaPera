import type { Account, Budget, Transaction } from '../db/repositories/types';
import { monthOf } from './dates';
import { activeAccountIds } from './stats';

export function categorySpent(
  accounts: Account[],
  transactions: Transaction[],
  categoryId: string,
  month: string,
): number {
  const active = activeAccountIds(accounts);
  let sum = 0;
  for (const t of transactions) {
    if (
      t.kind === 'expense' &&
      t.category_id === categoryId &&
      monthOf(t.date) === month &&
      active.has(t.account_id)
    ) {
      sum += t.amount;
    }
  }
  return sum;
}

export function budgetConsumed(
  accounts: Account[],
  transactions: Transaction[],
  budgets: Budget[],
  month: string,
): number | null {
  const cap = totalCap(budgets, month);
  if (cap === 0) return null;
  return budgetedSpent(accounts, transactions, budgets, month) / cap;
}

export function totalCap(budgets: Budget[], month: string): number {
  let sum = 0;
  for (const b of budgets) {
    if (b.month === month) sum += b.cap_amount;
  }
  return sum;
}

function budgetedSpent(
  accounts: Account[],
  transactions: Transaction[],
  budgets: Budget[],
  month: string,
): number {
  const capCounts = new Map<string, number>();
  for (const b of budgets) {
    if (b.month === month) {
      capCounts.set(b.category_id, (capCounts.get(b.category_id) ?? 0) + 1);
    }
  }
  if (capCounts.size === 0) return 0;
  const active = activeAccountIds(accounts);
  let sum = 0;
  for (const t of transactions) {
    if (
      t.kind !== 'expense' ||
      t.category_id === null ||
      monthOf(t.date) !== month ||
      !active.has(t.account_id)
    ) {
      continue;
    }
    const mult = capCounts.get(t.category_id);
    if (mult !== undefined) sum += t.amount * mult;
  }
  return sum;
}

export function budgetUsed(
  accounts: Account[],
  transactions: Transaction[],
  budgets: Budget[],
  categoryId: string,
  month: string,
): number | null {
  let cap = 0;
  for (const b of budgets) {
    if (b.month === month && b.category_id === categoryId) cap += b.cap_amount;
  }
  if (cap === 0) return null;
  return (categorySpent(accounts, transactions, categoryId, month) / cap) * 100;
}

export function budgetRemaining(
  accounts: Account[],
  transactions: Transaction[],
  budgets: Budget[],
  month: string,
): number {
  return totalCap(budgets, month) - budgetedSpent(accounts, transactions, budgets, month);
}

export function dailySafeSpend(
  accounts: Account[],
  transactions: Transaction[],
  budgets: Budget[],
  month: string,
  daysLeft: number,
): number | null {
  if (daysLeft <= 0) return null;
  return budgetRemaining(accounts, transactions, budgets, month) / daysLeft;
}

export function vsBudget(
  accounts: Account[],
  transactions: Transaction[],
  budgets: Budget[],
  month: string,
): number | null {
  const cap = totalCap(budgets, month);
  if (cap === 0) return null;
  return ((budgetedSpent(accounts, transactions, budgets, month) - cap) / cap) * 100;
}

export interface CategorySpend {
  category_id: string | null;
  amount: number;
}

export function spentByCategory(
  accounts: Account[],
  transactions: Transaction[],
  month: string,
): CategorySpend[] {
  const active = activeAccountIds(accounts);
  const sums = new Map<string | null, number>();
  for (const t of transactions) {
    if (t.kind !== 'expense' || monthOf(t.date) !== month || !active.has(t.account_id)) continue;
    sums.set(t.category_id, (sums.get(t.category_id) ?? 0) + t.amount);
  }
  return [...sums.entries()]
    .map(([category_id, amount]) => ({ category_id, amount }))
    .sort((a, b) => b.amount - a.amount);
}

export interface BudgetDonutSlice {
  category_id: string | null;
  amount: number;
  fraction: number;
}

export interface BudgetDonutSummary {
  totalSpent: number;
  cappedSpent: number;
  spentPct: number | null;
  slices: BudgetDonutSlice[];
}

export function budgetDonutSummary(
  slices: CategorySpend[],
  budgets: Budget[],
  capTotal: number,
  month?: string,
): BudgetDonutSummary {
  let totalSpent = 0;
  const cappedIds = new Set<string>();
  for (const b of budgets) {
    if (!month || b.month === month) cappedIds.add(b.category_id);
  }
  let cappedSpent = 0;
  for (const s of slices) {
    totalSpent += s.amount;
    if (s.category_id !== null && cappedIds.has(s.category_id)) cappedSpent += s.amount;
  }
  const spentPct = capTotal > 0 ? Math.round((cappedSpent / capTotal) * 100) : null;
  const denominator = capTotal > 0 ? Math.max(capTotal, totalSpent) : totalSpent;
  return {
    totalSpent,
    cappedSpent,
    spentPct,
    slices: slices.map((s) => ({
      category_id: s.category_id,
      amount: s.amount,
      fraction: denominator > 0 ? s.amount / denominator : 0,
    })),
  };
}
