import type { Account, Budget, Sweep, Transaction } from '../db/repositories/types';
import { addDays, isoWeekdayIndex } from './calendar';
import { budgetRemaining } from './budgets';
import { earliestMonth, monthIndex, monthOf, shiftMonth } from './dates';
import { accountsById, savingsFlow } from './stats';
import { cumulativeSavingsForMonths } from './statistics';

export const MILESTONE_STEPS: readonly number[] = [
  1000000, 5000000, 10000000, 25000000, 50000000, 100000000,
];

export const STREAK_HISTORY_WEEKS = 8;

const MS_PER_DAY = 86_400_000;

function utcDayNum(iso: string): number {
  return (
    Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) /
    MS_PER_DAY
  );
}

export function isoWeekStart(date: string): string {
  return addDays(date, -isoWeekdayIndex(date));
}

export function isoWeekEnd(date: string): string {
  return addDays(isoWeekStart(date), 6);
}

export function isoWeekKey(date: string): string {
  const day = utcDayNum(date);
  const isoDow = (((day + 3) % 7) + 7) % 7;
  const thu = day - isoDow + 3;
  const year = new Date(thu * MS_PER_DAY).getUTCFullYear();
  const jan4 = Date.UTC(year, 0, 4) / MS_PER_DAY;
  const firstThu = jan4 - ((((jan4 + 3) % 7) + 7) % 7) + 3;
  const week = Math.floor((thu - firstThu) / 7) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function sNetByWeek(accounts: Account[], transactions: Transaction[]): Map<string, number> {
  const byId = accountsById(accounts);
  const weeks = new Map<string, number>();
  for (const t of transactions) {
    const flow = savingsFlow(byId, t);
    if (flow === 0) continue;
    const key = isoWeekKey(t.date);
    weeks.set(key, (weeks.get(key) ?? 0) + flow);
  }
  return weeks;
}

export interface StreakWeek {
  week: string;
  start: string;
  end: string;
  sNet: number;
  swept: boolean;
  current: boolean;
}

export interface StreakInfo {
  weeks: number;
  history: StreakWeek[];
}

export function sweptWeekKeys(sweeps: Sweep[], transactions: Transaction[]): Set<string> {
  if (sweeps.length === 0) return new Set();
  const byId = new Map(transactions.map((t) => [t.id, t]));
  const keys = new Set<string>();
  for (const s of sweeps) {
    const txn = byId.get(s.transaction_id);
    if (txn !== undefined) keys.add(isoWeekKey(txn.date));
  }
  return keys;
}

export function streak(
  accounts: Account[],
  transactions: Transaction[],
  todayISO: string,
  sweptWeeks: ReadonlySet<string> = new Set(),
): StreakInfo {
  const perWeek = sNetByWeek(accounts, transactions);
  const currentKey = isoWeekKey(todayISO);
  const history: StreakWeek[] = [];
  let weeks = 0;
  let cursor = isoWeekStart(todayISO);

  for (;;) {
    const key = isoWeekKey(cursor);
    const net = perWeek.get(key) ?? 0;
    if (net <= 0) {
      if (key === currentKey) {
        cursor = addDays(cursor, -7);
        continue;
      }
      break;
    }
    const swept = sweptWeeks.has(key);
    history.push({
      week: key,
      start: cursor,
      end: addDays(cursor, 6),
      sNet: net,
      swept,
      current: key === currentKey,
    });
    weeks += swept ? 2 : 1;
    cursor = addDays(cursor, -7);
  }

  history.reverse();
  return { weeks, history };
}

export function streakBars(info: StreakInfo, count = STREAK_HISTORY_WEEKS): StreakWeek[] {
  return info.history.slice(-count);
}

export interface MilestoneRow {
  amount: number;
  reached: boolean;
  reachedMonth: string | null;
  monthsTaken: number | null;
  toGo: number | null;
  next: boolean;
}

export function milestones(
  accounts: Account[],
  transactions: Transaction[],
  currentMonth: string,
  steps: readonly number[] = MILESTONE_STEPS,
): MilestoneRow[] {
  const start = earliestMonth(transactions);
  const months: string[] = [];
  if (start !== null && start <= currentMonth) {
    for (let m = start; m <= currentMonth; m = shiftMonth(m, 1)) months.push(m);
  }
  const totalsByMonth = cumulativeSavingsForMonths(accounts, transactions, months);
  const saved = months.map((m) => ({ month: m, total: totalsByMonth.get(m) ?? 0 }));
  const current = saved.length === 0 ? 0 : saved[saved.length - 1]!.total;

  let baseline = months[0] ?? null;
  let nextTaken = false;
  return steps.map((amount) => {
    const crossed = saved.find((s) => s.total >= amount) ?? null;
    if (crossed !== null) {
      const monthsTaken = baseline === null ? null : monthIndex(crossed.month) - monthIndex(baseline);
      baseline = crossed.month;
      return { amount, reached: true, reachedMonth: crossed.month, monthsTaken, toGo: null, next: false };
    }
    const next = !nextTaken;
    nextTaken = true;
    return {
      amount,
      reached: false,
      reachedMonth: null,
      monthsTaken: null,
      toGo: next ? amount - current : null,
      next,
    };
  });
}

export function visibleMilestones(rows: MilestoneRow[]): MilestoneRow[] {
  const nextAt = rows.findIndex((r) => r.next);
  if (nextAt === -1) return rows;
  return rows.slice(0, nextAt + 2);
}

export interface SweepOffer {
  month: string;
  leftover: number;
}

export function sweepOffer(
  accounts: Account[],
  transactions: Transaction[],
  budgets: Budget[],
  todayISO: string,
  sweptMonths: ReadonlySet<string> = new Set(),
): SweepOffer | null {
  const month = shiftMonth(monthOf(todayISO), -1);
  if (sweptMonths.has(month)) return null;
  const leftover = budgetRemaining(accounts, transactions, budgets, month);
  if (leftover <= 0) return null;
  return { month, leftover };
}
