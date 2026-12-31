import type { ComputedRef, Ref, ShallowRef } from 'vue';
import type {
  Account,
  AdjustmentReason,
  BalanceAdjustment,
  Budget,
  Category,
  DiscountLog,
  Goal,
  InvestmentValue,
  Recurring,
  SavedItem,
  SplitPreset,
  Sweep,
  Transaction,
} from '../../db/repositories/types';
import { nextDueAfter, type RecurringTemplate } from '../../domain/dues';
import type { SeriesPoint } from '../../domain/statistics';
import { momChange } from '../../domain/stats';

export interface NewTransaction {
  amount: number;
  kind: Transaction['kind'];
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  date: string;
  note: string | null;
  recurring_id?: string | null;
  saved_item_id?: string | null;
  discount_rule_id?: string | null;
}

export interface CapUpdate {
  categoryId: string;
  capCentavos: number;
}

export interface NewBalanceAdjustment {
  accountId: string;
  actualBalance: number;
  date: string;
  reason: AdjustmentReason;
  note: string | null;
}

export interface LedgerState {
  accounts: ShallowRef<Account[]>;
  categories: ShallowRef<Category[]>;
  transactions: ShallowRef<Transaction[]>;
  presets: ShallowRef<SplitPreset[]>;
  goals: ShallowRef<Goal[]>;
  recurring: ShallowRef<Recurring[]>;
  investmentValues: ShallowRef<InvestmentValue[]>;
  savedItems: ShallowRef<SavedItem[]>;
  discountLogs: ShallowRef<DiscountLog[]>;
  sweeps: ShallowRef<Sweep[]>;
  balanceAdjustments: ShallowRef<BalanceAdjustment[]>;
  allBudgets: ShallowRef<Budget[]>;
  today: Ref<string>;
  month: Ref<string>;
  loaded: Ref<boolean>;
  liveMonth: ComputedRef<string>;
  prevLiveMonth: ComputedRef<string>;
  accountsByIdMap: ComputedRef<Map<string, Account>>;
  activeAccountIdsSet: ComputedRef<Set<string>>;
  monthTransactions: ComputedRef<Transaction[]>;
  liveMonthTransactions: ComputedRef<Transaction[]>;
  prevLiveMonthTransactions: ComputedRef<Transaction[]>;
  budgets: ComputedRef<Budget[]>;
  liveMonthBudgets: ComputedRef<Budget[]>;
  lastMonthBudgets: ComputedRef<Budget[]>;
}

export const EMPTY_TXNS: Transaction[] = [];
export const EMPTY_BUDGETS: Budget[] = [];
export const RECENTS_LIMIT = 5;
export const STATS_WINDOW = 6;

export function loanExhausted(r: Recurring): boolean {
  return r.kind === 'loan' && r.remaining_payments !== null && r.remaining_payments <= 0;
}

export function advanceRecurring(r: Recurring, tmpl: RecurringTemplate): Recurring {
  return {
    ...r,
    next_due: nextDueAfter(r.next_due, r.frequency, tmpl.interval_months),
    remaining_payments:
      r.kind === 'loan' && r.remaining_payments !== null
        ? Math.max(0, r.remaining_payments - 1)
        : r.remaining_payments,
  };
}

export function hasMissingOrArchivedAccount(
  tmpl: RecurringTemplate,
  accountsById: Map<string, Account>,
): boolean {
  const from = accountsById.get(tmpl.account_id);
  if (!from || from.archived) return true;
  if (tmpl.to_account_id !== null) {
    const to = accountsById.get(tmpl.to_account_id);
    if (!to || to.archived) return true;
  }
  return false;
}

export function completedChange(points: SeriesPoint[]): number | null {
  const done = points.filter((p) => !p.partial).map((p) => p.value);
  if (done.length < 2) return null;
  return momChange(done[done.length - 1]!, done[done.length - 2]!);
}

/**
 * Inserts a newly created transaction while preserving SQLite's
 * `ORDER BY date DESC, rowid DESC` ordering (newest insert wins ties on same date).
 */
export function insertTransactionSorted(list: Transaction[], txn: Transaction): Transaction[] {
  const idx = list.findIndex((existing) => existing.date <= txn.date);
  if (idx === -1) return [...list, txn];
  const next = list.slice();
  next.splice(idx, 0, txn);
  return next;
}

export function sortAccounts(list: Account[]): Account[] {
  return [...list].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export function sortGoals(list: Goal[]): Goal[] {
  return [...list].sort((a, b) => {
    if (a.deadline === b.deadline) return 0;
    if (a.deadline === null) return -1;
    if (b.deadline === null) return 1;
    return a.deadline < b.deadline ? -1 : 1;
  });
}

export function sortRecurring(list: Recurring[]): Recurring[] {
  return [...list].sort((a, b) => (a.next_due < b.next_due ? -1 : a.next_due > b.next_due ? 1 : 0));
}

export function sortInvestmentValues(list: InvestmentValue[]): InvestmentValue[] {
  return [...list].sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0));
}

export function sortSweeps(list: Sweep[]): Sweep[] {
  return [...list].sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0));
}

export function insertBalanceAdjustmentSorted(
  list: BalanceAdjustment[],
  entry: BalanceAdjustment,
): BalanceAdjustment[] {
  const idx = list.findIndex((existing) => existing.date <= entry.date);
  if (idx === -1) return [...list, entry];
  const next = list.slice();
  next.splice(idx, 0, entry);
  return next;
}

export function sortSavedItems(list: SavedItem[]): SavedItem[] {
  return [...list].sort((a, b) => {
    if (b.use_count !== a.use_count) return b.use_count - a.use_count;
    if (a.last_used_at === b.last_used_at) return 0;
    if (a.last_used_at === null) return 1;
    if (b.last_used_at === null) return -1;
    return b.last_used_at > a.last_used_at ? 1 : -1;
  });
}

export function dedupeByKeyKeepLast<T>(rows: readonly T[], keyOf: (row: T) => string): T[] {
  const map = new Map<string, T>();
  for (const row of rows) map.set(keyOf(row), row);
  return [...map.values()];
}
