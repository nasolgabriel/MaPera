import type { Account, Transaction } from '../db/repositories/types';
import { monthOf } from './dates';

export function totalContributions(account: Account, transactions: Transaction[]): number {
  let sum = account.starting_balance;
  for (const t of transactions) {
    if (t.kind === 'transfer' && t.to_account_id === account.id) sum += t.amount;
  }
  return sum;
}

export function totalWithdrawals(account: Account, transactions: Transaction[]): number {
  let sum = 0;
  for (const t of transactions) {
    if (t.kind === 'transfer' && t.account_id === account.id) sum += t.amount;
  }
  return sum;
}

export function investmentReturns(
  account: Account,
  transactions: Transaction[],
  marketValue: number | null,
): number | null {
  if (marketValue === null) return null;
  return marketValue - totalContributions(account, transactions) + totalWithdrawals(account, transactions);
}

export function returnPct(
  account: Account,
  transactions: Transaction[],
  marketValue: number | null,
): number | null {
  if (marketValue === null) return null;
  const basis = totalContributions(account, transactions);
  if (basis === 0) return null;
  const r = marketValue - basis + totalWithdrawals(account, transactions);
  return (r / basis) * 100;
}

export function monthContributions(account: Account, transactions: Transaction[], month: string): number {
  let net = 0;
  for (const t of transactions) {
    if (t.kind !== 'transfer' || monthOf(t.date) !== month) continue;
    if (t.to_account_id === account.id) net += t.amount;
    if (t.account_id === account.id) net -= t.amount;
  }
  return net;
}

export function periodGrowth(
  account: Account,
  transactions: Transaction[],
  valueThisMonth: number | null,
  valuePrevMonth: number | null,
  month: string,
): number | null {
  if (valueThisMonth === null || valuePrevMonth === null) return null;
  return valueThisMonth - valuePrevMonth - monthContributions(account, transactions, month);
}

export interface InvestmentMetrics {
  returns: number | null;
  returnPct: number | null;
  periodGrowth: number | null;
}

export function investmentSummary(
  account: Account,
  transactions: Transaction[],
  marketValue: number | null,
  prevMarketValue: number | null,
  valueMonth: string | null,
): InvestmentMetrics {
  if (marketValue === null) {
    return { returns: null, returnPct: null, periodGrowth: null };
  }
  let contributions = account.starting_balance;
  let withdrawals = 0;
  let monthNet = 0;
  const needMonth = valueMonth !== null && prevMarketValue !== null;

  for (const t of transactions) {
    if (t.kind !== 'transfer') continue;
    const isIn = t.to_account_id === account.id;
    const isOut = t.account_id === account.id;
    if (isIn) contributions += t.amount;
    if (isOut) withdrawals += t.amount;
    if (needMonth && (isIn || isOut) && monthOf(t.date) === valueMonth) {
      if (isIn) monthNet += t.amount;
      if (isOut) monthNet -= t.amount;
    }
  }

  const returns = marketValue - contributions + withdrawals;
  return {
    returns,
    returnPct: contributions === 0 ? null : (returns / contributions) * 100,
    periodGrowth: needMonth ? marketValue - prevMarketValue - monthNet : null,
  };
}
