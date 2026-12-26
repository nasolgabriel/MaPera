import { daysInMonth, formatMonthDay, monthOf, monthsBetween, shiftMonth } from './dates';
import type { Account, Recurring, Transaction } from '../db/repositories/types';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export interface RecurringTemplate {
  amount: number;
  kind: 'expense' | 'income' | 'transfer';
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  note: string | null;
  total_payments: number | null;
  interval_months: number | null;
}

const MAX_TEMPLATE_CACHE = 128;
const templateCache = new Map<string, RecurringTemplate | null>();

function cacheTemplate(json: string, value: RecurringTemplate | null): RecurringTemplate | null {
  if (templateCache.size >= MAX_TEMPLATE_CACHE) {
    const oldest = templateCache.keys().next().value;
    if (oldest !== undefined) templateCache.delete(oldest);
  }
  const frozen = value === null ? null : Object.freeze(value);
  templateCache.set(json, frozen);
  return frozen;
}

export function parseRecurringTemplate(json: string): RecurringTemplate | null {
  if (templateCache.has(json)) {
    return templateCache.get(json) ?? null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return cacheTemplate(json, null);
  }
  if (typeof raw !== 'object' || raw === null) return cacheTemplate(json, null);
  const t = raw as Record<string, unknown>;

  if (typeof t.amount !== 'number' || !Number.isInteger(t.amount) || t.amount < 0) {
    return cacheTemplate(json, null);
  }
  if (t.kind !== 'expense' && t.kind !== 'income' && t.kind !== 'transfer') {
    return cacheTemplate(json, null);
  }
  if (typeof t.account_id !== 'string') return cacheTemplate(json, null);

  const to_account_id = nullableString(t.to_account_id);
  if (to_account_id === INVALID) return cacheTemplate(json, null);
  const category_id = nullableString(t.category_id);
  if (category_id === INVALID) return cacheTemplate(json, null);
  const note = nullableString(t.note);
  if (note === INVALID) return cacheTemplate(json, null);

  const total_payments = nullablePositiveInt(t.total_payments);
  if (total_payments === INVALID) return cacheTemplate(json, null);
  const interval_months = nullablePositiveInt(t.interval_months);
  if (interval_months === INVALID) return cacheTemplate(json, null);

  return cacheTemplate(json, {
    amount: t.amount,
    kind: t.kind,
    account_id: t.account_id,
    to_account_id,
    category_id,
    note,
    total_payments,
    interval_months,
  });
}

const INVALID = Symbol('invalid');

function nullableString(v: unknown): string | null | typeof INVALID {
  if (v === undefined || v === null) return null;
  return typeof v === 'string' ? v : INVALID;
}

function nullablePositiveInt(v: unknown): number | null | typeof INVALID {
  if (v === undefined || v === null) return null;
  return typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : INVALID;
}

export function nextDueAfter(
  nextDue: string,
  frequency: Recurring['frequency'],
  intervalMonths?: number | null,
): string {
  const step = frequency === 'custom' ? intervalMonths ?? 12 : 1;
  const day = Number(nextDue.slice(8, 10));
  const tm = shiftMonth(monthOf(nextDue), step);
  const clampedDay = Math.min(day, daysInMonth(tm));
  return formatMonthDay(tm, clampedDay);
}

export interface DueRow {
  id: string;
  name: string;
  amount: number;
  dueDay: number;
  kind: Recurring['kind'];
  paid: boolean;
  loanTotal: number | null;
  loanRemaining: number | null;
}

function hasArchivedAccount(
  tmpl: RecurringTemplate,
  byId: Map<string, Account> | null,
): boolean {
  if (byId === null) return false;
  if (byId.get(tmpl.account_id)?.archived === true) return true;
  if (tmpl.to_account_id !== null && byId.get(tmpl.to_account_id)?.archived === true) return true;
  return false;
}

export function dueThisMonth(
  recurrings: Recurring[],
  transactions: Transaction[],
  month: string,
  accounts?: Account[],
): DueRow[] {
  const byId = accounts ? new Map(accounts.map((a) => [a.id, a])) : null;
  const linkedInMonth = new Set<string>();
  for (const t of transactions) {
    if (t.recurring_id !== null && monthOf(t.date) === month) {
      linkedInMonth.add(t.recurring_id);
    }
  }

  const rows: DueRow[] = [];
  for (const r of recurrings) {
    if (r.kind === 'transfer') continue;
    const tmpl = parseRecurringTemplate(r.template);
    if (tmpl === null) continue;

    const linked = linkedInMonth.has(r.id);
    if (!linked && hasArchivedAccount(tmpl, byId)) continue;
    if (!linked && r.kind === 'loan' && r.remaining_payments !== null && r.remaining_payments <= 0) {
      continue;
    }
    const scheduledHere = monthOf(r.next_due) === month;
    if (!linked && !scheduledHere) continue;

    rows.push({
      id: r.id,
      name: tmpl.note && tmpl.note.trim() !== '' ? tmpl.note : capitalize(r.kind),
      amount: tmpl.amount,
      dueDay: Number(r.next_due.slice(8, 10)),
      kind: r.kind,
      paid: linked,
      loanTotal: tmpl.total_payments,
      loanRemaining: r.remaining_payments,
    });
  }
  return rows;
}

export function duesTotal(rows: DueRow[]): number {
  return rows.reduce((sum, r) => sum + r.amount, 0);
}

export function stillDue(rows: DueRow[]): number {
  return rows.reduce((sum, r) => (r.paid ? sum : sum + r.amount), 0);
}

export interface NextMonthDues {
  total: number;
  delta: number;
  reason: string | null;
}

export function dueNextMonth(
  recurrings: Recurring[],
  month: string,
  accounts?: Account[],
): NextMonthDues {
  const byId = accounts ? new Map(accounts.map((a) => [a.id, a])) : null;
  const nextM = shiftMonth(month, 1);
  let thisTotal = 0;
  let nextTotal = 0;
  const appeared: string[] = [];
  const dropped: string[] = [];

  for (const r of recurrings) {
    if (r.kind === 'transfer') continue;
    const tmpl = parseRecurringTemplate(r.template);
    if (tmpl === null) continue;
    if (hasArchivedAccount(tmpl, byId)) continue;
    const here = occursInMonth(r, tmpl, month);
    const next = occursInMonth(r, tmpl, nextM);
    if (here) thisTotal += tmpl.amount;
    if (next) nextTotal += tmpl.amount;
    const name = tmpl.note && tmpl.note.trim() !== '' ? tmpl.note : capitalize(r.kind);
    if (next && !here) appeared.push(name);
    if (here && !next) dropped.push(name);
  }

  return { total: nextTotal, delta: nextTotal - thisTotal, reason: diffReason(appeared, dropped, nextM) };
}

function occursInMonth(r: Recurring, tmpl: RecurringTemplate, targetMonth: string): boolean {
  const index = monthsBetween(monthOf(r.next_due), targetMonth);
  if (index < 0) return false;
  if (r.frequency === 'custom') {
    const step = tmpl.interval_months ?? 12;
    return index % step === 0;
  }
  if (r.kind === 'loan' && r.remaining_payments !== null) return index < r.remaining_payments;
  return true;
}

function diffReason(appeared: string[], dropped: string[], nextMonth: string): string | null {
  if (appeared.length > 0) {
    return `${appeared[0]} lands in ${MONTH_NAMES[Number(nextMonth.slice(5, 7)) - 1]}`;
  }
  if (dropped.length > 0) return `${dropped[0]} ends`;
  return null;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
