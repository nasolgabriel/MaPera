import type { Account, Transaction } from '../db/repositories/types';
import { daysInMonth, formatLocalDate, formatMonthDay, monthOf } from './dates';
import { activeAccountIds } from './stats';

export { daysInMonth };

export function isoWeekdayIndex(date: string): number {
  const d = new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  return (d.getDay() + 6) % 7;
}

export function leadingBlanks(month: string): number {
  return isoWeekdayIndex(`${month}-01`);
}

export function addDays(date: string, delta: number): string {
  const d = new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) + delta);
  return formatLocalDate(d);
}

export function spendByDay(
  accounts: Account[],
  transactions: Transaction[],
  month: string,
): Map<string, number> {
  return sumExpensesByDate(accounts, transactions, (date) => monthOf(date) === month);
}

export function spendByDayInRange(
  accounts: Account[],
  transactions: Transaction[],
  startISO: string,
  endISO: string,
): Map<string, number> {
  return sumExpensesByDate(accounts, transactions, (date) => date >= startISO && date <= endISO);
}

function sumExpensesByDate(
  accounts: Account[],
  transactions: Transaction[],
  inWindow: (date: string) => boolean,
): Map<string, number> {
  const active = activeAccountIds(accounts);
  const sums = new Map<string, number>();
  for (const t of transactions) {
    if (t.kind !== 'expense' || !inWindow(t.date) || !active.has(t.account_id)) continue;
    sums.set(t.date, (sums.get(t.date) ?? 0) + t.amount);
  }
  return sums;
}

export function dailyCapAverage(totalCap: number, month: string): number | null {
  if (totalCap <= 0) return null;
  return totalCap / daysInMonth(month);
}

export type DayLevel = 'none' | 'light' | 'heavy' | 'over';

export interface MonthDayCell {
  date: string | null;
  day: number | null;
  spend: number;
  level: DayLevel;
  isToday: boolean;
  isFuture: boolean;
}

function levelOf(spend: number, dayCap: number | null, meanSpend: number): DayLevel {
  if (spend <= 0) return 'none';
  if (dayCap !== null) {
    if (spend > dayCap) return 'over';
    return spend >= dayCap / 2 ? 'heavy' : 'light';
  }
  return meanSpend > 0 && spend >= meanSpend ? 'heavy' : 'light';
}

export function monthGrid(
  month: string,
  todayISO: string,
  spend: Map<string, number>,
  dayCap: number | null,
): MonthDayCell[] {
  const total = daysInMonth(month);
  let spent = 0;
  for (const v of spend.values()) spent += v;
  const meanSpend = spent / total;

  const blank: MonthDayCell = { date: null, day: null, spend: 0, level: 'none', isToday: false, isFuture: false };
  const cells: MonthDayCell[] = Array.from({ length: leadingBlanks(month) }, () => ({ ...blank }));

  for (let day = 1; day <= total; day++) {
    const date = formatMonthDay(month, day);
    const amount = spend.get(date) ?? 0;
    cells.push({
      date,
      day,
      spend: amount,
      level: levelOf(amount, dayCap, meanSpend),
      isToday: date === todayISO,
      isFuture: date > todayISO,
    });
  }

  while (cells.length % 7 !== 0) cells.push({ ...blank });
  return cells;
}

export interface DaySpend {
  date: string;
  weekdayIndex: number;
  spend: number;
}

export function lastSevenDays(spend: Map<string, number>, endISO: string): DaySpend[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(endISO, i - 6);
    return { date, weekdayIndex: isoWeekdayIndex(date), spend: spend.get(date) ?? 0 };
  });
}

export function sumSpend(days: DaySpend[]): number {
  return days.reduce((sum, d) => sum + d.spend, 0);
}

export function averagePerDay(days: DaySpend[]): number | null {
  if (days.length === 0) return null;
  return sumSpend(days) / days.length;
}
