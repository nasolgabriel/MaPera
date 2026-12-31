import type { Account, BalanceAdjustment, Transaction } from '../db/repositories/types';
import { earliestMonth, monthIndex, monthOf, shiftMonth } from './dates';
import { accountsById, activeAccountIds, isSavingsAccount, savingsFlow, totalSaved } from './stats';

export interface SeriesPoint {
  month: string;
  value: number;
  partial: boolean;
}

export function monthKeys(currentMonth: string, count: number): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) keys.push(shiftMonth(currentMonth, -i));
  return keys;
}

export function totalSavedAsOf(
  accounts: Account[],
  transactions: Transaction[],
  month: string,
  adjustments: BalanceAdjustment[] = [],
): number {
  const upToMonth = transactions.filter((t) => monthOf(t.date) <= month);
  const adjUpToMonth = adjustments.filter((a) => monthOf(a.date) <= month);
  return totalSaved(accounts, upToMonth, adjUpToMonth);
}

function point(month: string, value: number, currentMonth: string): SeriesPoint {
  return { month, value, partial: month === currentMonth };
}

export function cumulativeSavingsForMonths(
  accounts: Account[],
  transactions: Transaction[],
  months: string[],
  adjustments: BalanceAdjustment[] = [],
): Map<string, number> {
  const result = new Map<string, number>();
  if (months.length === 0) return result;

  const sorted = [...new Set(months)].sort();
  const firstMonth = sorted[0]!;
  const lastMonth = sorted[sorted.length - 1]!;

  const savIds = new Set<string>();
  let running = 0;
  for (const a of accounts) {
    if (!a.archived && isSavingsAccount(a)) {
      savIds.add(a.id);
      running += a.starting_balance;
    }
  }

  const deltaByMonth = new Map<string, number>();
  for (const t of transactions) {
    let delta = 0;
    if (t.kind === 'income') {
      if (savIds.has(t.account_id)) delta = t.amount;
    } else if (t.kind === 'expense') {
      if (savIds.has(t.account_id)) delta = -t.amount;
    } else if (t.kind === 'transfer') {
      if (savIds.has(t.account_id)) delta -= t.amount;
      if (t.to_account_id !== null && savIds.has(t.to_account_id)) delta += t.amount;
    }
    if (delta === 0) continue;
    const m = monthOf(t.date);
    if (m <= firstMonth) {
      running += delta;
    } else if (m <= lastMonth) {
      deltaByMonth.set(m, (deltaByMonth.get(m) ?? 0) + delta);
    }
  }
  for (const a of adjustments) {
    if (a.delta === 0 || !savIds.has(a.account_id)) continue;
    const m = monthOf(a.date);
    if (m <= firstMonth) {
      running += a.delta;
    } else if (m <= lastMonth) {
      deltaByMonth.set(m, (deltaByMonth.get(m) ?? 0) + a.delta);
    }
  }

  const deltaMonths = [...deltaByMonth.keys()].sort();
  let di = 0;
  for (const target of sorted) {
    while (di < deltaMonths.length && deltaMonths[di]! <= target) {
      running += deltaByMonth.get(deltaMonths[di]!)!;
      di += 1;
    }
    result.set(target, running);
  }
  return result;
}

export function savingsSeries(
  accounts: Account[],
  transactions: Transaction[],
  months: string[],
  currentMonth: string,
  adjustments: BalanceAdjustment[] = [],
): SeriesPoint[] {
  const totals = cumulativeSavingsForMonths(accounts, transactions, months, adjustments);
  return months.map((m) => point(m, totals.get(m) ?? 0, currentMonth));
}

export function expenseSeries(
  accounts: Account[],
  transactions: Transaction[],
  months: string[],
  currentMonth: string,
): SeriesPoint[] {
  const targetSet = new Set(months);
  const active = activeAccountIds(accounts);
  const byMonth = new Map<string, number>();
  for (const t of transactions) {
    if (t.kind !== 'expense' || !active.has(t.account_id)) continue;
    const m = monthOf(t.date);
    if (targetSet.has(m)) byMonth.set(m, (byMonth.get(m) ?? 0) + t.amount);
  }
  return months.map((m) => point(m, byMonth.get(m) ?? 0, currentMonth));
}

export function netSeries(
  accounts: Account[],
  transactions: Transaction[],
  months: string[],
  currentMonth: string,
): SeriesPoint[] {
  const targetSet = new Set(months);
  const byId = accountsById(accounts);
  const byMonth = new Map<string, number>();
  for (const t of transactions) {
    const m = monthOf(t.date);
    if (!targetSet.has(m)) continue;
    let delta = 0;
    if (t.kind === 'income') {
      const acc = byId.get(t.account_id);
      if (acc && !acc.archived) delta = t.amount;
    } else if (t.kind === 'expense') {
      const acc = byId.get(t.account_id);
      if (acc && !acc.archived) delta = -t.amount;
    } else if (t.kind === 'transfer') {
      delta = -savingsFlow(byId, t);
    }
    if (delta !== 0) byMonth.set(m, (byMonth.get(m) ?? 0) + delta);
  }
  return months.map((m) => point(m, byMonth.get(m) ?? 0, currentMonth));
}

export function rollingAvg(values: number[], window = 3): number | null {
  if (values.length === 0) return null;
  const last = values.slice(-window);
  return last.reduce((sum, v) => sum + v, 0) / last.length;
}

export function rollingAvgSeries(points: SeriesPoint[], window = 3): Array<number | null> {
  const values = points.map((p) => p.value);
  return points.map((_, i) => rollingAvg(values.slice(0, i + 1), window));
}

export function savingsComparison(
  accounts: Account[],
  transactions: Transaction[],
  months: string[],
  currentMonth: string,
  precomputedSeries?: SeriesPoint[],
  adjustments: BalanceAdjustment[] = [],
): Array<number | null> {
  const earliest = earliestMonth(transactions);
  const hasYear = earliest !== null && monthIndex(currentMonth) - monthIndex(earliest) >= 12;
  if (!hasYear) {
    return rollingAvgSeries(
      precomputedSeries ?? savingsSeries(accounts, transactions, months, currentMonth, adjustments),
    );
  }
  const yearAgoMonths = months.map((m) => shiftMonth(m, -12));
  const totals = cumulativeSavingsForMonths(accounts, transactions, yearAgoMonths, adjustments);
  return yearAgoMonths.map((m) => totals.get(m) ?? 0);
}

export interface AccountSeries {
  account: Account;
  points: SeriesPoint[];
}

export function accountBalanceAsOf(
  account: Account,
  transactions: Transaction[],
  month: string,
  adjustments: BalanceAdjustment[] = [],
): number {
  let balance = account.starting_balance;
  for (const t of transactions) {
    if (monthOf(t.date) > month) continue;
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
    if (a.account_id === account.id && monthOf(a.date) <= month) balance += a.delta;
  }
  return balance;
}

export function accountSeries(
  account: Account,
  transactions: Transaction[],
  months: string[],
  currentMonth: string,
  adjustments: BalanceAdjustment[] = [],
): SeriesPoint[] {
  if (months.length === 0) return [];
  const sorted = [...new Set(months)].sort();
  const firstMonth = sorted[0]!;
  const lastMonth = sorted[sorted.length - 1]!;
  let running = account.starting_balance;
  const deltaByMonth = new Map<string, number>();

  for (const t of transactions) {
    let delta = 0;
    if (t.kind === 'income' && t.account_id === account.id) delta = t.amount;
    else if (t.kind === 'expense' && t.account_id === account.id) delta = -t.amount;
    else if (t.kind === 'transfer') {
      if (t.account_id === account.id) delta -= t.amount;
      if (t.to_account_id === account.id) delta += t.amount;
    }
    if (delta === 0) continue;
    const m = monthOf(t.date);
    if (m <= firstMonth) running += delta;
    else if (m <= lastMonth) deltaByMonth.set(m, (deltaByMonth.get(m) ?? 0) + delta);
  }
  for (const a of adjustments) {
    if (a.account_id !== account.id || a.delta === 0) continue;
    const m = monthOf(a.date);
    if (m <= firstMonth) running += a.delta;
    else if (m <= lastMonth) deltaByMonth.set(m, (deltaByMonth.get(m) ?? 0) + a.delta);
  }

  const deltaMonths = [...deltaByMonth.keys()].sort();
  const byMonth = new Map<string, number>();
  let di = 0;
  for (const target of sorted) {
    while (di < deltaMonths.length && deltaMonths[di]! <= target) {
      running += deltaByMonth.get(deltaMonths[di]!)!;
      di += 1;
    }
    byMonth.set(target, running);
  }
  return months.map((m) => point(m, byMonth.get(m) ?? account.starting_balance, currentMonth));
}

export function accountGrowthSeries(
  accounts: Account[],
  transactions: Transaction[],
  months: string[],
  currentMonth: string,
  adjustments: BalanceAdjustment[] = [],
): AccountSeries[] {
  const savAccounts = accounts.filter((a) => !a.archived && isSavingsAccount(a));
  if (savAccounts.length === 0 || months.length === 0) {
    return savAccounts.map((account) => ({ account, points: [] }));
  }

  const sorted = [...new Set(months)].sort();
  const firstMonth = sorted[0]!;
  const lastMonth = sorted[sorted.length - 1]!;

  const runningMap = new Map<string, number>();
  const deltasMap = new Map<string, Map<string, number>>();
  for (const a of savAccounts) {
    runningMap.set(a.id, a.starting_balance);
    deltasMap.set(a.id, new Map());
  }

  const applyDelta = (accountId: string, m: string, delta: number): void => {
    const cur = runningMap.get(accountId);
    if (cur === undefined) return;
    if (m <= firstMonth) {
      runningMap.set(accountId, cur + delta);
    } else if (m <= lastMonth) {
      const dm = deltasMap.get(accountId)!;
      dm.set(m, (dm.get(m) ?? 0) + delta);
    }
  };

  for (const t of transactions) {
    const m = monthOf(t.date);
    if (m > lastMonth) continue;
    if (t.kind === 'income') {
      applyDelta(t.account_id, m, t.amount);
    } else if (t.kind === 'expense') {
      applyDelta(t.account_id, m, -t.amount);
    } else if (t.kind === 'transfer') {
      applyDelta(t.account_id, m, -t.amount);
      if (t.to_account_id !== null) applyDelta(t.to_account_id, m, t.amount);
    }
  }
  for (const a of adjustments) {
    if (a.delta === 0) continue;
    const m = monthOf(a.date);
    if (m > lastMonth) continue;
    applyDelta(a.account_id, m, a.delta);
  }

  return savAccounts.map((account) => {
    let running = runningMap.get(account.id)!;
    const dm = deltasMap.get(account.id)!;
    const deltaMonths = [...dm.keys()].sort();
    const byMonth = new Map<string, number>();
    let di = 0;
    for (const target of sorted) {
      while (di < deltaMonths.length && deltaMonths[di]! <= target) {
        running += dm.get(deltaMonths[di]!)!;
        di += 1;
      }
      byMonth.set(target, running);
    }
    return {
      account,
      points: months.map((m) => point(m, byMonth.get(m) ?? account.starting_balance, currentMonth)),
    };
  });
}

