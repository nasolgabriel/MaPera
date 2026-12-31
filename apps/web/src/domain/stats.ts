import type { Account, BalanceAdjustment, Transaction } from '../db/repositories/types';
import { monthOf } from './dates';

export const SAVINGS_ACCOUNT_TYPES: ReadonlyArray<Account['type']> = ['bank', 'ewallet', 'investment'];

export function isSavingsAccount(account: Account): boolean {
  return SAVINGS_ACCOUNT_TYPES.includes(account.type);
}

export function accountBalance(
  account: Account,
  transactions: Transaction[],
  adjustments: BalanceAdjustment[] = [],
): number {
  let balance = account.starting_balance;
  for (const t of transactions) {
    if (t.kind === 'income' && t.account_id === account.id) {
      balance += t.amount;
    } else if (t.kind === 'expense' && t.account_id === account.id) {
      balance -= t.amount;
    } else if (t.kind === 'transfer') {
      if (t.account_id === account.id) balance -= t.amount;
      if (t.to_account_id === account.id) balance += t.amount;
    }
  }
  for (const a of adjustments) {
    if (a.account_id === account.id) balance += a.delta;
  }
  return balance;
}

export function allAccountBalances(
  accounts: Account[],
  transactions: Transaction[],
  adjustments: BalanceAdjustment[] = [],
): Map<string, number> {
  const balances = new Map<string, number>();
  for (const a of accounts) balances.set(a.id, a.starting_balance);
  for (const t of transactions) {
    if (t.kind === 'income') {
      const cur = balances.get(t.account_id);
      if (cur !== undefined) balances.set(t.account_id, cur + t.amount);
    } else if (t.kind === 'expense') {
      const cur = balances.get(t.account_id);
      if (cur !== undefined) balances.set(t.account_id, cur - t.amount);
    } else if (t.kind === 'transfer') {
      const from = balances.get(t.account_id);
      if (from !== undefined) balances.set(t.account_id, from - t.amount);
      if (t.to_account_id !== null) {
        const to = balances.get(t.to_account_id);
        if (to !== undefined) balances.set(t.to_account_id, to + t.amount);
      }
    }
  }
  for (const a of adjustments) {
    const cur = balances.get(a.account_id);
    if (cur !== undefined) balances.set(a.account_id, cur + a.delta);
  }
  return balances;
}

export function totalBalance(
  accounts: Account[],
  transactions: Transaction[],
  adjustments: BalanceAdjustment[] = [],
): number {
  const balances = allAccountBalances(accounts, transactions, adjustments);
  let sum = 0;
  for (const a of accounts) {
    if (!a.archived) sum += balances.get(a.id) ?? 0;
  }
  return sum;
}

export function totalSaved(
  accounts: Account[],
  transactions: Transaction[],
  adjustments: BalanceAdjustment[] = [],
): number {
  const balances = allAccountBalances(accounts, transactions, adjustments);
  let sum = 0;
  for (const a of accounts) {
    if (!a.archived && isSavingsAccount(a)) sum += balances.get(a.id) ?? 0;
  }
  return sum;
}

export function activeAccountIds(accounts: Account[]): Set<string> {
  const ids = new Set<string>();
  for (const a of accounts) {
    if (!a.archived) ids.add(a.id);
  }
  return ids;
}

export function income(accounts: Account[], transactions: Transaction[], month: string): number {
  const active = activeAccountIds(accounts);
  let sum = 0;
  for (const t of transactions) {
    if (t.kind === 'income' && monthOf(t.date) === month && active.has(t.account_id)) {
      sum += t.amount;
    }
  }
  return sum;
}

export function expenses(accounts: Account[], transactions: Transaction[], month: string): number {
  const active = activeAccountIds(accounts);
  let sum = 0;
  for (const t of transactions) {
    if (t.kind === 'expense' && monthOf(t.date) === month && active.has(t.account_id)) {
      sum += t.amount;
    }
  }
  return sum;
}

export function cashFlow(accounts: Account[], transactions: Transaction[], month: string): number {
  return income(accounts, transactions, month) - expenses(accounts, transactions, month);
}

export function accountsById(accounts: Account[]): Map<string, Account> {
  return new Map(accounts.map((a) => [a.id, a]));
}

export function savingsFlow(byId: Map<string, Account>, t: Transaction): number {
  if (t.kind !== 'transfer') return 0;
  const from = byId.get(t.account_id);
  const to = t.to_account_id ? byId.get(t.to_account_id) : undefined;
  if (!from || !to || from.archived || to.archived) return 0;
  const fromSavings = isSavingsAccount(from);
  const toSavings = isSavingsAccount(to);
  if (!fromSavings && toSavings) return t.amount;
  if (fromSavings && !toSavings) return -t.amount;
  return 0;
}

/** Net transfers into savings accounts minus withdrawals out of savings accounts for `month`. */
export function netSavingsFlow(
  accounts: Account[],
  transactions: Transaction[],
  month: string,
): number {
  const byId = accountsById(accounts);
  let net = 0;
  for (const t of transactions) {
    if (monthOf(t.date) !== month) continue;
    net += savingsFlow(byId, t);
  }
  return net;
}

/** Alias for `netSavingsFlow` (spec notation `S_net`). */
export const sNet = netSavingsFlow;

export function momChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function freeCashFlow(accounts: Account[], transactions: Transaction[], month: string): number {
  return cashFlow(accounts, transactions, month) - netSavingsFlow(accounts, transactions, month);
}
