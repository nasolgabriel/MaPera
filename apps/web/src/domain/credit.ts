import type { Account, Transaction } from '../db/repositories/types';
import { daysInMonth, formatMonthDay, monthOf, shiftMonth } from './dates';
import { accountBalance, income } from './stats';

export const UTILIZATION_LIMIT = 30;
export const INCOME_SHARE_LIMIT = 30;

export const MONTHLY_INTEREST_RATE = 0.035;

export type CheckState = 'ok' | 'bad' | 'unknown';

export interface CardHealth {
  account: Account;
  owed: number;
  creditLimit: number | null;
  utilization: number | null;
  cardSpend: number;
  incomeShare: number | null;
  payments: number;
  previousStatement: number;
  previousMonth: string;
  paidInFull: boolean;
  points: number | null;
  pointsRate: number | null;
  estimatedInterest: number | null;
  checks: { utilization: CheckState; incomeShare: CheckState; paidInFull: CheckState };
  healthy: boolean;
}

export function hasFailingCheck(health: CardHealth): boolean {
  return Object.values(health.checks).some((state) => state === 'bad');
}

export function previousMonth(month: string): string {
  return shiftMonth(month, -1);
}

export function amountOwed(account: Account, transactions: Transaction[]): number {
  return -accountBalance(account, transactions);
}

export function utilization(owed: number, creditLimit: number | null): number | null {
  if (creditLimit === null || creditLimit <= 0) return null;
  return (owed / creditLimit) * 100;
}

export function cardSpend(account: Account, transactions: Transaction[], month: string): number {
  let sum = 0;
  for (const t of transactions) {
    if (t.kind === 'expense' && t.account_id === account.id && monthOf(t.date) === month) {
      sum += t.amount;
    }
  }
  return sum;
}

export function incomeShare(spend: number, monthIncome: number): number | null {
  if (monthIncome === 0) return null;
  return (spend / monthIncome) * 100;
}

function statementDate(account: Account, month: string): string {
  const last = daysInMonth(month);
  const day = account.statement_day === null ? last : Math.min(account.statement_day, last);
  return formatMonthDay(month, day);
}

export function statementBalance(account: Account, transactions: Transaction[], month: string): number {
  const cutoff = statementDate(account, month);
  let balance = account.starting_balance;
  for (const t of transactions) {
    if (t.date > cutoff) continue;
    if (t.kind === 'income' && t.account_id === account.id) {
      balance += t.amount;
    } else if (t.kind === 'expense' && t.account_id === account.id) {
      balance -= t.amount;
    } else if (t.kind === 'transfer') {
      if (t.account_id === account.id) balance -= t.amount;
      if (t.to_account_id === account.id) balance += t.amount;
    }
  }
  return -balance;
}

export function cardPayments(account: Account, transactions: Transaction[], month: string): number {
  let sum = 0;
  for (const t of transactions) {
    if (t.kind === 'transfer' && t.to_account_id === account.id && monthOf(t.date) === month) {
      sum += t.amount;
    }
  }
  return sum;
}

export function paidInFull(account: Account, transactions: Transaction[], month: string): boolean {
  const owedLastStatement = statementBalance(account, transactions, previousMonth(month));
  if (owedLastStatement <= 0) return true;
  return cardPayments(account, transactions, month) >= owedLastStatement;
}

export function points(spend: number, pointsRate: number | null): number | null {
  if (pointsRate === null || pointsRate <= 0) return null;
  return Math.floor(spend / pointsRate);
}

export function estimatedInterest(owed: number, rate = MONTHLY_INTEREST_RATE): number | null {
  if (owed <= 0) return null;
  return Math.round(owed * rate);
}

export function cardHealth(
  account: Account,
  accounts: Account[],
  transactions: Transaction[],
  month: string,
  monthIncome?: number,
): CardHealth {
  const prev = previousMonth(month);
  const cutoff = statementDate(account, prev);

  let balance = account.starting_balance;
  let stmtBalance = account.starting_balance;
  let spend = 0;
  let payments = 0;

  for (const t of transactions) {
    let delta = 0;
    if (t.kind === 'income' && t.account_id === account.id) {
      delta = t.amount;
    } else if (t.kind === 'expense' && t.account_id === account.id) {
      delta = -t.amount;
      if (monthOf(t.date) === month) spend += t.amount;
    } else if (t.kind === 'transfer') {
      if (t.account_id === account.id) delta -= t.amount;
      if (t.to_account_id === account.id) {
        delta += t.amount;
        if (monthOf(t.date) === month) payments += t.amount;
      }
    }
    if (delta !== 0) {
      balance += delta;
      if (t.date <= cutoff) stmtBalance += delta;
    }
  }

  const owed = -balance;
  const previousStatement = -stmtBalance;
  const util = utilization(owed, account.credit_limit);
  const share = incomeShare(spend, monthIncome ?? income(accounts, transactions, month));
  const cleared = previousStatement <= 0 || payments >= previousStatement;

  const checks = {
    utilization: util === null ? 'unknown' : util <= UTILIZATION_LIMIT ? 'ok' : 'bad',
    incomeShare: share === null ? 'unknown' : share <= INCOME_SHARE_LIMIT ? 'ok' : 'bad',
    paidInFull: cleared ? 'ok' : 'bad',
  } satisfies CardHealth['checks'];

  return {
    account,
    owed,
    creditLimit: account.credit_limit,
    utilization: util,
    cardSpend: spend,
    incomeShare: share,
    payments,
    previousStatement,
    previousMonth: prev,
    paidInFull: cleared,
    points: points(spend, account.points_rate),
    pointsRate: account.points_rate,
    estimatedInterest: cleared ? null : estimatedInterest(owed),
    checks,
    healthy: checks.utilization === 'ok' && checks.incomeShare === 'ok' && checks.paidInFull === 'ok',
  };
}
