import { monthOf, shiftMonth } from './dates';
import { accountsById, savingsFlow } from './stats';
import type { Account, Goal, Transaction } from '../db/repositories/types';

export type SavingsLevel = 'Bronze' | 'Silver' | 'Gold';

export function savingsLevel(pct: number): SavingsLevel {
  if (pct >= 15) return 'Gold';
  if (pct >= 5) return 'Silver';
  return 'Bronze';
}

export interface SavingsRate {
  pct: number;
  capped: boolean;
  level: SavingsLevel;
}

export function savingsRate(sNetT: number, incomeT: number): SavingsRate | null {
  if (incomeT === 0) return null;
  const raw = (sNetT / incomeT) * 100;
  const capped = raw > 100;
  return { pct: capped ? 100 : raw, capped, level: savingsLevel(raw) };
}

export function avgContribution(
  accounts: Account[],
  transactions: Transaction[],
  currentMonth: string,
): number | null {
  const m0 = currentMonth;
  const m1 = shiftMonth(currentMonth, -1);
  const m2 = shiftMonth(currentMonth, -2);
  const months = [m0, m1, m2];
  const monthIdx = new Map<string, number>([
    [m0, 0],
    [m1, 1],
    [m2, 2],
  ]);

  const byId = accountsById(accounts);
  const inc = [0, 0, 0];
  const net = [0, 0, 0];

  for (const t of transactions) {
    const idx = monthIdx.get(monthOf(t.date));
    if (idx === undefined) continue;
    if (t.kind === 'income') {
      const acc = byId.get(t.account_id);
      if (acc && !acc.archived) inc[idx]! += t.amount;
    } else if (t.kind === 'transfer') {
      net[idx]! += savingsFlow(byId, t);
    }
  }

  let sum = 0;
  let count = 0;
  for (let i = 0; i < months.length; i += 1) {
    if (inc[i] === 0) continue;
    sum += net[i]!;
    count += 1;
  }
  return count === 0 ? null : sum / count;
}

export function goalToGo(goal: Goal): number {
  return Math.max(0, goal.target_amount - goal.saved_amount);
}

export function goalFraction(goal: Goal): number {
  if (goal.target_amount <= 0) return 0;
  return Math.min(1, Math.max(0, goal.saved_amount / goal.target_amount));
}

export function projectedGoalMonth(
  goal: Goal,
  avgPerMonth: number | null,
  todayISO: string,
): string | null {
  const remaining = goalToGo(goal);
  if (remaining <= 0) return null;
  if (avgPerMonth === null || avgPerMonth <= 0) return null;
  const months = Math.ceil(remaining / avgPerMonth);
  return shiftMonth(monthOf(todayISO), months);
}
