import type { Account, AdjustmentReason, BalanceAdjustment } from '../db/repositories/types';
import { monthOf } from './dates';

export const ADJUSTMENT_REASONS: ReadonlyArray<{ id: AdjustmentReason; label: string }> = [
  { id: 'interest', label: 'Interest earned' },
  { id: 'fee_tax', label: 'Fee / tax' },
  { id: 'cash_count', label: 'Cash count' },
  { id: 'correction', label: 'Correction' },
  { id: 'other', label: 'Other' },
];

export const ADJUSTMENT_REASON_LABEL = Object.fromEntries(
  ADJUSTMENT_REASONS.map((r) => [r.id, r.label]),
) as Record<AdjustmentReason, string>;

const MS_PER_DAY = 86_400_000;

function parseISODateUTC(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const ms = Date.UTC(y, m - 1, d);
  return Number.isFinite(ms) ? ms : null;
}

export function daysBetweenISO(fromISO: string, toISO: string): number | null {
  const start = parseISODateUTC(fromISO);
  const end = parseISODateUTC(toISO);
  if (start === null || end === null) return null;
  return Math.round((end - start) / MS_PER_DAY);
}

export function defaultAdjustmentReason(account: Account, delta: number): AdjustmentReason {
  if (account.type === 'cash') return 'cash_count';
  if (account.type === 'bank' || account.type === 'ewallet' || account.type === 'investment') {
    if (delta > 0) return 'interest';
    if (delta < 0) return 'fee_tax';
  }
  return 'correction';
}

export function previousAdjustmentDate(
  accountId: string,
  adjustments: BalanceAdjustment[],
  asOfDate: string,
  excludeId?: string,
): string | null {
  let latest: string | null = null;
  for (const a of adjustments) {
    if (a.account_id !== accountId) continue;
    if (excludeId !== undefined && a.id === excludeId) continue;
    if (a.date > asOfDate) continue;
    if (latest === null || a.date > latest) latest = a.date;
  }
  return latest;
}

export function impliedApyPct(
  previousBalance: number,
  delta: number,
  days: number | null,
): number | null {
  if (previousBalance <= 0 || delta <= 0 || days === null || days < 1) return null;
  const ratio = delta / previousBalance;
  const apy = (Math.pow(1 + ratio, 365 / days) - 1) * 100;
  if (!Number.isFinite(apy) || apy > 9999) return null;
  return apy;
}

export function periodChangePct(previousBalance: number, delta: number): number | null {
  if (previousBalance === 0 || delta === 0) return null;
  const pct = (delta / Math.abs(previousBalance)) * 100;
  return Number.isFinite(pct) ? pct : null;
}

export interface AdjustmentPreview {
  previousBalance: number;
  actualBalance: number;
  delta: number;
  periodPct: number | null;
  previousDate: string | null;
  daysSinceLast: number | null;
  impliedApyPct: number | null;
}

export function previewAdjustment(
  account: Account,
  previousBalance: number,
  actualBalance: number,
  date: string,
  reason: AdjustmentReason,
  existingAdjustments: BalanceAdjustment[],
): AdjustmentPreview {
  const delta = actualBalance - previousBalance;
  const periodPct = periodChangePct(previousBalance, delta);
  const previousDate = previousAdjustmentDate(account.id, existingAdjustments, date);
  const rawDays = previousDate !== null ? daysBetweenISO(previousDate, date) : null;
  const daysSinceLast = rawDays !== null && rawDays >= 1 ? rawDays : null;
  const apy =
    reason === 'interest' ? impliedApyPct(previousBalance, delta, daysSinceLast) : null;

  return {
    previousBalance,
    actualBalance,
    delta,
    periodPct,
    previousDate,
    daysSinceLast,
    impliedApyPct: apy,
  };
}

export function adjustmentSumForAccount(
  accountId: string,
  adjustments: BalanceAdjustment[],
  upToMonth?: string,
): number {
  let sum = 0;
  for (const a of adjustments) {
    if (a.account_id !== accountId) continue;
    if (upToMonth !== undefined && monthOf(a.date) > upToMonth) continue;
    sum += a.delta;
  }
  return sum;
}

export interface AccountAdjustmentsSummary {
  interestEarned: number;
  feesAndTax: number;
  netAdjustments: number;
  count: number;
  lastDate: string | null;
}

export function accountAdjustmentsSummary(
  accountId: string,
  adjustments: BalanceAdjustment[],
  month?: string,
): AccountAdjustmentsSummary {
  let interestEarned = 0;
  let feesAndTax = 0;
  let netAdjustments = 0;
  let count = 0;
  let lastDate: string | null = null;

  for (const a of adjustments) {
    if (a.account_id !== accountId) continue;
    if (month !== undefined && monthOf(a.date) !== month) continue;
    count += 1;
    netAdjustments += a.delta;
    if (a.reason === 'interest' && a.delta > 0) interestEarned += a.delta;
    if (a.reason === 'fee_tax' && a.delta < 0) feesAndTax += Math.abs(a.delta);
    if (lastDate === null || a.date > lastDate) lastDate = a.date;
  }

  return { interestEarned, feesAndTax, netAdjustments, count, lastDate };
}

export function totalInterestEarned(
  accounts: Account[],
  adjustments: BalanceAdjustment[],
  month?: string,
): number {
  const activeIds = new Set(accounts.filter((a) => !a.archived).map((a) => a.id));
  let sum = 0;
  for (const a of adjustments) {
    if (!activeIds.has(a.account_id)) continue;
    if (month !== undefined && monthOf(a.date) !== month) continue;
    if (a.reason === 'interest' && a.delta > 0) sum += a.delta;
  }
  return sum;
}
