export const BACKUP_FORMAT = 'mapera-backup' as const;
export const BACKUP_VERSION = 1 as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;

export interface BackupAccount {
  id: string;
  name: string;
  type: 'cash' | 'ewallet' | 'bank' | 'investment' | 'credit_card';
  starting_balance: number;
  essence_color: string;
  archived: boolean;
  credit_limit: number | null;
  statement_day: number | null;
  due_day: number | null;
  points_rate: number | null;
}

export interface BackupCategory {
  id: string;
  name: string;
  icon: string;
  kind: 'expense' | 'income';
  sort_order: number;
}

export interface BackupTransaction {
  id: string;
  amount: number;
  kind: 'expense' | 'income' | 'transfer';
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  date: string;
  note: string | null;
  discount_rule_id: string | null;
  recurring_id: string | null;
  saved_item_id: string | null;
}

export interface BackupBudget {
  id: string;
  category_id: string;
  month: string;
  cap_amount: number;
}

export interface BackupGoal {
  id: string;
  name: string;
  target_amount: number;
  deadline: string | null;
  account_id: string | null;
  saved_amount: number;
}

export interface BackupRecurring {
  id: string;
  template: string;
  kind: 'subscription' | 'loan' | 'bill' | 'transfer';
  frequency: 'monthly' | 'custom';
  next_due: string;
  auto_post: boolean;
  remaining_payments: number | null;
}

export interface BackupSavedItem {
  id: string;
  name: string;
  description: string | null;
  usual_price: number;
  last_price: number | null;
  category_id: string | null;
  kind: 'expense' | 'income';
  use_count: number;
  last_used_at: string | null;
}

export interface BackupSplitPreset {
  id: string;
  name: string;
  buckets: string;
}

export interface BackupInvestmentValue {
  id: string;
  account_id: string;
  month: string;
  value: number;
}

export interface BackupDiscountLog {
  id: string;
  transaction_id: string;
  base_amount: number;
}

export interface BackupSweep {
  id: string;
  month: string;
  transaction_id: string;
}

export interface LedgerSnapshot {
  accounts: BackupAccount[];
  categories: BackupCategory[];
  transactions: BackupTransaction[];
  budgets: BackupBudget[];
  goals: BackupGoal[];
  recurring: BackupRecurring[];
  saved_items: BackupSavedItem[];
  split_presets: BackupSplitPreset[];
  investment_values: BackupInvestmentValue[];
  discount_logs: BackupDiscountLog[];
  sweeps: BackupSweep[];
}

export interface BackupPayload {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  tables: LedgerSnapshot;
}

export interface BackupSummary {
  exportedAt: string;
  accounts: number;
  categories: number;
  transactions: number;
  budgets: number;
  goals: number;
  recurring: number;
  saved_items: number;
  split_presets: number;
  investment_values: number;
  discount_logs: number;
  sweeps: number;
}

export type BackupParseResult =
  | { ok: true; payload: BackupPayload; summary: BackupSummary }
  | { ok: false; error: string };

const ACCOUNT_TYPES = new Set(['cash', 'ewallet', 'bank', 'investment', 'credit_card']);
const CATEGORY_KINDS = new Set(['expense', 'income']);
const TXN_KINDS = new Set(['expense', 'income', 'transfer']);
const RECURRING_KINDS = new Set(['subscription', 'loan', 'bill', 'transfer']);
const RECURRING_FREQS = new Set(['monthly', 'custom']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function isNullableInt(value: unknown): value is number | null {
  return value === null || isSafeInt(value);
}

function collectIds(rows: unknown[], tableName: string): { ok: true; ids: Set<string> } | { ok: false; error: string } {
  const ids = new Set<string>();
  for (const row of rows) {
    if (!isRecord(row) || !isNonEmptyString(row.id)) {
      return { ok: false, error: `Invalid row id in ${tableName}.` };
    }
    if (ids.has(row.id)) {
      return { ok: false, error: `Duplicate id "${row.id}" in ${tableName}.` };
    }
    ids.add(row.id);
  }
  return { ok: true, ids };
}

export function buildBackupPayload(snapshot: LedgerSnapshot, exportedAt: string): BackupPayload {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    tables: {
      accounts: snapshot.accounts.map((a) => ({ ...a })),
      categories: snapshot.categories.map((c) => ({ ...c })),
      transactions: snapshot.transactions.map((t) => ({ ...t })),
      budgets: snapshot.budgets.map((b) => ({ ...b })),
      goals: snapshot.goals.map((g) => ({ ...g })),
      recurring: snapshot.recurring.map((r) => ({ ...r })),
      saved_items: snapshot.saved_items.map((s) => ({ ...s })),
      split_presets: snapshot.split_presets.map((p) => ({ ...p })),
      investment_values: snapshot.investment_values.map((v) => ({ ...v })),
      discount_logs: snapshot.discount_logs.map((d) => ({ ...d })),
      sweeps: snapshot.sweeps.map((s) => ({ ...s })),
    },
  };
}

export function parseBackupPayload(raw: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Backup file is not valid JSON.' };
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'Backup root must be a JSON object.' };
  }
  if (parsed.format !== BACKUP_FORMAT) {
    return { ok: false, error: 'Unrecognized backup format.' };
  }
  if (parsed.version !== BACKUP_VERSION) {
    return { ok: false, error: 'Unsupported backup version.' };
  }
  if (!isNonEmptyString(parsed.exportedAt)) {
    return { ok: false, error: 'Backup timestamp is missing.' };
  }
  if (!isRecord(parsed.tables)) {
    return { ok: false, error: 'Backup tables are missing.' };
  }

  const tableNames = [
    'accounts',
    'categories',
    'transactions',
    'budgets',
    'goals',
    'recurring',
    'saved_items',
    'split_presets',
    'investment_values',
    'discount_logs',
    'sweeps',
  ] as const;

  for (const name of tableNames) {
    if (!Array.isArray(parsed.tables[name])) {
      return { ok: false, error: `Missing table "${name}" in backup.` };
    }
  }

  const tables = parsed.tables as Record<(typeof tableNames)[number], unknown[]>;

  const accountIdCheck = collectIds(tables.accounts, 'accounts');
  if (!accountIdCheck.ok) return accountIdCheck;
  const categoryIdCheck = collectIds(tables.categories, 'categories');
  if (!categoryIdCheck.ok) return categoryIdCheck;
  const recurringIdCheck = collectIds(tables.recurring, 'recurring');
  if (!recurringIdCheck.ok) return recurringIdCheck;
  const savedItemIdCheck = collectIds(tables.saved_items, 'saved_items');
  if (!savedItemIdCheck.ok) return savedItemIdCheck;
  const txnIdCheck = collectIds(tables.transactions, 'transactions');
  if (!txnIdCheck.ok) return txnIdCheck;
  const budgetIdCheck = collectIds(tables.budgets, 'budgets');
  if (!budgetIdCheck.ok) return budgetIdCheck;
  const goalIdCheck = collectIds(tables.goals, 'goals');
  if (!goalIdCheck.ok) return goalIdCheck;
  const presetIdCheck = collectIds(tables.split_presets, 'split_presets');
  if (!presetIdCheck.ok) return presetIdCheck;
  const invIdCheck = collectIds(tables.investment_values, 'investment_values');
  if (!invIdCheck.ok) return invIdCheck;
  const discountIdCheck = collectIds(tables.discount_logs, 'discount_logs');
  if (!discountIdCheck.ok) return discountIdCheck;
  const sweepIdCheck = collectIds(tables.sweeps, 'sweeps');
  if (!sweepIdCheck.ok) return sweepIdCheck;

  const accountIds = accountIdCheck.ids;
  const categoryIds = categoryIdCheck.ids;
  const recurringIds = recurringIdCheck.ids;
  const savedItemIds = savedItemIdCheck.ids;
  const txnIds = txnIdCheck.ids;

  const accounts: BackupAccount[] = [];
  for (const row of tables.accounts) {
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.name) ||
      typeof row.type !== 'string' ||
      !ACCOUNT_TYPES.has(row.type) ||
      !isSafeInt(row.starting_balance) ||
      !isNonEmptyString(row.essence_color) ||
      typeof row.archived !== 'boolean' ||
      !isNullableInt(row.credit_limit) ||
      !isNullableInt(row.statement_day) ||
      !isNullableInt(row.due_day) ||
      !isNullableInt(row.points_rate)
    ) {
      return { ok: false, error: 'Invalid account record in backup.' };
    }
    accounts.push({
      id: row.id,
      name: row.name,
      type: row.type as BackupAccount['type'],
      starting_balance: row.starting_balance,
      essence_color: row.essence_color,
      archived: row.archived,
      credit_limit: row.credit_limit,
      statement_day: row.statement_day,
      due_day: row.due_day,
      points_rate: row.points_rate,
    });
  }

  const categories: BackupCategory[] = [];
  for (const row of tables.categories) {
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.name) ||
      typeof row.icon !== 'string' ||
      typeof row.kind !== 'string' ||
      !CATEGORY_KINDS.has(row.kind) ||
      !isSafeInt(row.sort_order)
    ) {
      return { ok: false, error: 'Invalid category record in backup.' };
    }
    categories.push({
      id: row.id,
      name: row.name,
      icon: row.icon,
      kind: row.kind as BackupCategory['kind'],
      sort_order: row.sort_order,
    });
  }

  const recurring: BackupRecurring[] = [];
  for (const row of tables.recurring) {
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.id) ||
      typeof row.template !== 'string' ||
      typeof row.kind !== 'string' ||
      !RECURRING_KINDS.has(row.kind) ||
      typeof row.frequency !== 'string' ||
      !RECURRING_FREQS.has(row.frequency) ||
      typeof row.next_due !== 'string' ||
      !DATE_RE.test(row.next_due) ||
      typeof row.auto_post !== 'boolean' ||
      !isNullableInt(row.remaining_payments)
    ) {
      return { ok: false, error: 'Invalid recurring record in backup.' };
    }
    recurring.push({
      id: row.id,
      template: row.template,
      kind: row.kind as BackupRecurring['kind'],
      frequency: row.frequency as BackupRecurring['frequency'],
      next_due: row.next_due,
      auto_post: row.auto_post,
      remaining_payments: row.remaining_payments,
    });
  }

  const saved_items: BackupSavedItem[] = [];
  for (const row of tables.saved_items) {
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.name) ||
      !isNullableString(row.description) ||
      !isSafeInt(row.usual_price) ||
      !isNullableInt(row.last_price) ||
      !isNullableString(row.category_id) ||
      typeof row.kind !== 'string' ||
      !CATEGORY_KINDS.has(row.kind) ||
      !isSafeInt(row.use_count) ||
      !isNullableString(row.last_used_at)
    ) {
      return { ok: false, error: 'Invalid saved item record in backup.' };
    }
    if (row.category_id !== null && !categoryIds.has(row.category_id)) {
      return { ok: false, error: `Saved item "${row.id}" references missing category.` };
    }
    saved_items.push({
      id: row.id,
      name: row.name,
      description: row.description,
      usual_price: row.usual_price,
      last_price: row.last_price,
      category_id: row.category_id,
      kind: row.kind as BackupSavedItem['kind'],
      use_count: row.use_count,
      last_used_at: row.last_used_at,
    });
  }

  const transactions: BackupTransaction[] = [];
  for (const row of tables.transactions) {
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.id) ||
      !isSafeInt(row.amount) ||
      typeof row.kind !== 'string' ||
      !TXN_KINDS.has(row.kind) ||
      !isNonEmptyString(row.account_id) ||
      !isNullableString(row.to_account_id) ||
      !isNullableString(row.category_id) ||
      typeof row.date !== 'string' ||
      !DATE_RE.test(row.date) ||
      !isNullableString(row.note) ||
      !isNullableString(row.discount_rule_id) ||
      !isNullableString(row.recurring_id) ||
      !isNullableString(row.saved_item_id)
    ) {
      return { ok: false, error: 'Invalid transaction record in backup.' };
    }
    if (!accountIds.has(row.account_id)) {
      return { ok: false, error: `Transaction "${row.id}" references missing account.` };
    }
    if (row.to_account_id !== null && !accountIds.has(row.to_account_id)) {
      return { ok: false, error: `Transaction "${row.id}" references missing destination account.` };
    }
    if (row.category_id !== null && !categoryIds.has(row.category_id)) {
      return { ok: false, error: `Transaction "${row.id}" references missing category.` };
    }
    if (row.recurring_id !== null && !recurringIds.has(row.recurring_id)) {
      return { ok: false, error: `Transaction "${row.id}" references missing recurring entry.` };
    }
    if (row.saved_item_id !== null && !savedItemIds.has(row.saved_item_id)) {
      return { ok: false, error: `Transaction "${row.id}" references missing saved item.` };
    }
    transactions.push({
      id: row.id,
      amount: row.amount,
      kind: row.kind as BackupTransaction['kind'],
      account_id: row.account_id,
      to_account_id: row.to_account_id,
      category_id: row.category_id,
      date: row.date,
      note: row.note,
      discount_rule_id: row.discount_rule_id,
      recurring_id: row.recurring_id,
      saved_item_id: row.saved_item_id,
    });
  }

  const budgets: BackupBudget[] = [];
  for (const row of tables.budgets) {
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.category_id) ||
      typeof row.month !== 'string' ||
      !MONTH_RE.test(row.month) ||
      !isSafeInt(row.cap_amount)
    ) {
      return { ok: false, error: 'Invalid budget record in backup.' };
    }
    if (!categoryIds.has(row.category_id)) {
      return { ok: false, error: `Budget "${row.id}" references missing category.` };
    }
    budgets.push({
      id: row.id,
      category_id: row.category_id,
      month: row.month,
      cap_amount: row.cap_amount,
    });
  }

  const goals: BackupGoal[] = [];
  for (const row of tables.goals) {
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.name) ||
      !isSafeInt(row.target_amount) ||
      !isNullableString(row.deadline) ||
      !isNullableString(row.account_id) ||
      !isSafeInt(row.saved_amount)
    ) {
      return { ok: false, error: 'Invalid goal record in backup.' };
    }
    if (row.account_id !== null && !accountIds.has(row.account_id)) {
      return { ok: false, error: `Goal "${row.id}" references missing account.` };
    }
    goals.push({
      id: row.id,
      name: row.name,
      target_amount: row.target_amount,
      deadline: row.deadline,
      account_id: row.account_id,
      saved_amount: row.saved_amount,
    });
  }

  const split_presets: BackupSplitPreset[] = [];
  for (const row of tables.split_presets) {
    if (!isRecord(row) || !isNonEmptyString(row.id) || !isNonEmptyString(row.name) || typeof row.buckets !== 'string') {
      return { ok: false, error: 'Invalid split preset record in backup.' };
    }
    split_presets.push({ id: row.id, name: row.name, buckets: row.buckets });
  }

  const investment_values: BackupInvestmentValue[] = [];
  for (const row of tables.investment_values) {
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.account_id) ||
      typeof row.month !== 'string' ||
      !MONTH_RE.test(row.month) ||
      !isSafeInt(row.value)
    ) {
      return { ok: false, error: 'Invalid investment value record in backup.' };
    }
    if (!accountIds.has(row.account_id)) {
      return { ok: false, error: `Investment value "${row.id}" references missing account.` };
    }
    investment_values.push({ id: row.id, account_id: row.account_id, month: row.month, value: row.value });
  }

  const discount_logs: BackupDiscountLog[] = [];
  for (const row of tables.discount_logs) {
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.transaction_id) ||
      !isSafeInt(row.base_amount)
    ) {
      return { ok: false, error: 'Invalid discount log record in backup.' };
    }
    if (!txnIds.has(row.transaction_id)) {
      return { ok: false, error: `Discount log "${row.id}" references missing transaction.` };
    }
    discount_logs.push({ id: row.id, transaction_id: row.transaction_id, base_amount: row.base_amount });
  }

  const sweeps: BackupSweep[] = [];
  const sweepMonths = new Set<string>();
  for (const row of tables.sweeps) {
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.id) ||
      typeof row.month !== 'string' ||
      !MONTH_RE.test(row.month) ||
      !isNonEmptyString(row.transaction_id)
    ) {
      return { ok: false, error: 'Invalid sweep record in backup.' };
    }
    if (sweepMonths.has(row.month)) {
      return { ok: false, error: `Duplicate sweep month "${row.month}".` };
    }
    if (!txnIds.has(row.transaction_id)) {
      return { ok: false, error: `Sweep "${row.id}" references missing transaction.` };
    }
    sweepMonths.add(row.month);
    sweeps.push({ id: row.id, month: row.month, transaction_id: row.transaction_id });
  }

  const payload: BackupPayload = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: parsed.exportedAt,
    tables: {
      accounts,
      categories,
      transactions,
      budgets,
      goals,
      recurring,
      saved_items,
      split_presets,
      investment_values,
      discount_logs,
      sweeps,
    },
  };

  return {
    ok: true,
    payload,
    summary: {
      exportedAt: parsed.exportedAt,
      accounts: accounts.length,
      categories: categories.length,
      transactions: transactions.length,
      budgets: budgets.length,
      goals: goals.length,
      recurring: recurring.length,
      saved_items: saved_items.length,
      split_presets: split_presets.length,
      investment_values: investment_values.length,
      discount_logs: discount_logs.length,
      sweeps: sweeps.length,
    },
  };
}

export function formatCentavosDecimal(centavos: number): string {
  const sign = centavos < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(centavos));
  const whole = Math.trunc(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

function escapeCsvCell(raw: string): string {
  if (raw.includes(',') || raw.includes('"') || raw.includes('\n') || raw.includes('\r')) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function transactionsToCsv(
  transactions: BackupTransaction[],
  accounts: BackupAccount[],
  categories: BackupCategory[],
): string {
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const categoryNames = new Map(categories.map((c) => [c.id, c.name]));
  const ordered = [...transactions].sort((a, b) => {
    if (a.date !== b.date) return a.date > b.date ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const header = [
    'date',
    'kind',
    'amount_php',
    'amount_centavos',
    'account',
    'to_account',
    'category',
    'note',
    'recurring_id',
    'saved_item_id',
    'discount_rule_id',
  ].join(',');

  const rows = ordered.map((t) =>
    [
      t.date,
      t.kind,
      formatCentavosDecimal(t.amount),
      String(t.amount),
      accountNames.get(t.account_id) ?? t.account_id,
      t.to_account_id !== null ? accountNames.get(t.to_account_id) ?? t.to_account_id : '',
      t.category_id !== null ? categoryNames.get(t.category_id) ?? t.category_id : '',
      t.note ?? '',
      t.recurring_id ?? '',
      t.saved_item_id ?? '',
      t.discount_rule_id ?? '',
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}
