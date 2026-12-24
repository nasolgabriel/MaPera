import { daysInMonth } from './calendar';

export type SplitTarget =
  | { type: 'budget'; category_id: string }
  | { type: 'account'; account_id: string };

export interface SplitBucket {
  target: SplitTarget;
  mode: 'percent' | 'fixed';
  value: number;
}

export interface SplitAllocation {
  bucket: SplitBucket;
  amount: number;
}

export interface SplitResult {
  allocations: SplitAllocation[];
  leftFree: number;
  overAllocated: boolean;
}

export function allocateSplit(incomeCentavos: number, buckets: SplitBucket[]): SplitResult {
  const allocations = buckets.map((bucket) => ({
    bucket,
    amount:
      bucket.mode === 'fixed'
        ? bucket.value
        : Math.floor((incomeCentavos * bucket.value) / 10000),
  }));
  const total = allocations.reduce((sum, a) => sum + a.amount, 0);
  return {
    allocations,
    leftFree: incomeCentavos - total,
    overAllocated: total > incomeCentavos,
  };
}

export function parsePresetBuckets(json: string): SplitBucket[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(raw)) return null;
  const buckets: SplitBucket[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return null;
    const b = item as Record<string, unknown>;
    if (b.mode !== 'percent' && b.mode !== 'fixed') return null;
    if (typeof b.value !== 'number' || !Number.isInteger(b.value) || b.value < 0) return null;
    const t = b.target as Record<string, unknown> | undefined;
    if (typeof t !== 'object' || t === null) return null;
    let target: SplitTarget;
    if (t.type === 'budget' && typeof t.category_id === 'string') {
      target = { type: 'budget', category_id: t.category_id };
    } else if (t.type === 'account' && typeof t.account_id === 'string') {
      target = { type: 'account', account_id: t.account_id };
    } else {
      return null;
    }
    buckets.push({ target, mode: b.mode, value: b.value });
  }
  return buckets;
}

export function daysLeftInMonth(todayISO: string, month: string): number {
  const length = daysInMonth(month);
  const todayMonth = todayISO.slice(0, 7);
  if (todayMonth === month) return length - Number(todayISO.slice(8, 10)) + 1;
  return todayMonth > month ? 0 : length;
}
