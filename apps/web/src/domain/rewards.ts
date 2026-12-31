import type { Account, Category, Transaction } from '../db/repositories/types';
import { formatPesoCompact } from '../utils/money';
import { monthOf } from './dates';

export type RewardKind = 'points' | 'miles' | 'cashback';

export interface RewardCategoryRule {
  category_id?: string | null;
  category_name: string;
  /** Points/miles multiplier (e.g. 2, 3, or 0 to exclude). */
  multiplier?: number;
  /** Cashback override in basis points (e.g. 400 = 4%, 0 = excluded). */
  cashback_bps?: number;
}

export interface RewardConfig {
  preset_id: string | null;
  kind: RewardKind;
  unit_label: string;
  /** Centavos per 1 point/mile (e.g. 4000 = ₱40). Null for cashback. */
  earn_rate_centavos: number | null;
  /** Cashback rate in basis points (100 = 1%, 30 = 0.3%). Null for points/miles. */
  cashback_bps: number | null;
  /** Optional monthly cap: integer units (points/miles) or integer centavos (cashback). */
  monthly_cap: number | null;
  category_rules: RewardCategoryRule[];
}

export interface RewardSummary {
  kind: RewardKind;
  /** Integer units for points/miles; integer centavos for cashback. */
  earned: number;
  unitLabel: string;
  rateSummary: string;
  capped: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function defaultUnitLabel(kind: RewardKind): string {
  if (kind === 'points') return 'pts';
  if (kind === 'miles') return 'miles';
  return 'PHP';
}

function sanitizeCategoryRules(raw: unknown, kind: RewardKind): RewardCategoryRule[] {
  if (!Array.isArray(raw)) return [];
  const rules: RewardCategoryRule[] = [];

  for (const item of raw) {
    if (!isRecord(item)) continue;

    const categoryId =
      typeof item.category_id === 'string' && item.category_id.trim().length > 0
        ? item.category_id.trim()
        : null;
    const categoryName = typeof item.category_name === 'string' ? item.category_name.trim() : '';

    if (categoryId === null && categoryName.length === 0) continue;

    const rule: RewardCategoryRule = { category_name: categoryName };
    if (categoryId !== null) {
      rule.category_id = categoryId;
    } else if (item.category_id === null) {
      rule.category_id = null;
    }

    if (kind === 'points' || kind === 'miles') {
      if (
        typeof item.multiplier !== 'number' ||
        !Number.isFinite(item.multiplier) ||
        item.multiplier < 0
      ) {
        continue;
      }
      rule.multiplier = item.multiplier;
    } else {
      if (
        typeof item.cashback_bps !== 'number' ||
        !Number.isSafeInteger(item.cashback_bps) ||
        item.cashback_bps < 0 ||
        item.cashback_bps > 10000
      ) {
        continue;
      }
      rule.cashback_bps = item.cashback_bps;
    }

    rules.push(rule);
  }

  return rules;
}

export function parseRewardConfig(
  account: Pick<Account, 'reward_config' | 'points_rate'>,
): RewardConfig | null {
  if (typeof account.reward_config === 'string' && account.reward_config.trim().length > 0) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(account.reward_config);
    } catch {
      return null;
    }

    if (!isRecord(parsed)) return null;

    const kind = parsed.kind;
    if (kind !== 'points' && kind !== 'miles' && kind !== 'cashback') {
      return null;
    }

    let earn_rate_centavos: number | null = null;
    let cashback_bps: number | null = null;

    if (kind === 'points' || kind === 'miles') {
      if (
        typeof parsed.earn_rate_centavos !== 'number' ||
        !Number.isSafeInteger(parsed.earn_rate_centavos) ||
        parsed.earn_rate_centavos <= 0
      ) {
        return null;
      }
      earn_rate_centavos = parsed.earn_rate_centavos;
    } else {
      if (
        typeof parsed.cashback_bps !== 'number' ||
        !Number.isSafeInteger(parsed.cashback_bps) ||
        parsed.cashback_bps < 0 ||
        parsed.cashback_bps > 10000
      ) {
        return null;
      }
      cashback_bps = parsed.cashback_bps;
    }

    const monthly_cap =
      typeof parsed.monthly_cap === 'number' &&
      Number.isSafeInteger(parsed.monthly_cap) &&
      parsed.monthly_cap > 0
        ? parsed.monthly_cap
        : null;

    const unit_label =
      typeof parsed.unit_label === 'string' && parsed.unit_label.trim().length > 0
        ? parsed.unit_label.trim()
        : defaultUnitLabel(kind);

    const preset_id =
      typeof parsed.preset_id === 'string' && parsed.preset_id.trim().length > 0
        ? parsed.preset_id.trim()
        : null;

    const category_rules = sanitizeCategoryRules(parsed.category_rules, kind);

    return {
      preset_id,
      kind,
      unit_label,
      earn_rate_centavos,
      cashback_bps,
      monthly_cap,
      category_rules,
    };
  }

  if (account.points_rate !== null && account.points_rate > 0) {
    return {
      preset_id: null,
      kind: 'points',
      unit_label: 'pts',
      earn_rate_centavos: account.points_rate,
      cashback_bps: null,
      monthly_cap: null,
      category_rules: [],
    };
  }

  return null;
}

export function serializeRewardConfig(config: RewardConfig | null): string | null {
  return config === null ? null : JSON.stringify(config);
}

function findCategoryRule(
  rules: RewardCategoryRule[],
  categoryId: string | null,
  categoriesById: Map<string, Category>,
): RewardCategoryRule | undefined {
  if (categoryId === null || rules.length === 0) return undefined;

  const byId = rules.find(
    (r) => typeof r.category_id === 'string' && r.category_id.length > 0 && r.category_id === categoryId,
  );
  if (byId) return byId;

  const cat = categoriesById.get(categoryId);
  if (!cat) return undefined;
  const normalizedName = cat.name.trim().toLowerCase();
  if (normalizedName.length === 0) return undefined;

  return rules.find(
    (r) => !r.category_id && r.category_name.trim().toLowerCase() === normalizedName,
  );
}

function applyMonthlyCap(
  rawEarned: number,
  monthlyCap: number | null,
): { earned: number; capped: boolean } {
  if (monthlyCap === null || monthlyCap <= 0) {
    return { earned: rawEarned, capped: false };
  }
  return {
    earned: Math.min(rawEarned, monthlyCap),
    capped: rawEarned >= monthlyCap,
  };
}

export function computeCardRewards(
  config: RewardConfig | null,
  transactions: Transaction[],
  categories: Category[],
  accountId: string,
  month: string,
): RewardSummary | null {
  if (config === null) return null;

  const categoriesById = new Map(categories.map((c) => [c.id, c]));

  if (config.kind === 'points' || config.kind === 'miles') {
    if (config.earn_rate_centavos === null || config.earn_rate_centavos <= 0) return null;

    let weightedSpend = 0;
    for (const t of transactions) {
      if (t.kind !== 'expense' || t.account_id !== accountId || monthOf(t.date) !== month) {
        continue;
      }
      const rule = findCategoryRule(config.category_rules, t.category_id, categoriesById);
      const multiplier =
        rule?.multiplier !== undefined && Number.isFinite(rule.multiplier)
          ? Math.max(0, rule.multiplier)
          : 1;
      weightedSpend += Math.round(t.amount * multiplier);
    }

    const rawEarned = Math.floor(weightedSpend / config.earn_rate_centavos);
    const { earned, capped } = applyMonthlyCap(rawEarned, config.monthly_cap);

    return {
      kind: config.kind,
      earned,
      unitLabel: config.unit_label,
      rateSummary: `1 ${config.unit_label} / ${formatPesoCompact(config.earn_rate_centavos)}`,
      capped,
    };
  }

  if (config.cashback_bps === null || config.cashback_bps < 0) return null;

  let rawEarned = 0;
  for (const t of transactions) {
    if (t.kind !== 'expense' || t.account_id !== accountId || monthOf(t.date) !== month) {
      continue;
    }
    const rule = findCategoryRule(config.category_rules, t.category_id, categoriesById);
    const bps =
      rule?.cashback_bps !== undefined && Number.isSafeInteger(rule.cashback_bps)
        ? Math.max(0, rule.cashback_bps)
        : config.cashback_bps;
    if (bps > 0) {
      rawEarned += Math.round((t.amount * bps) / 10000);
    }
  }

  const { earned, capped } = applyMonthlyCap(rawEarned, config.monthly_cap);

  return {
    kind: 'cashback',
    earned,
    unitLabel: 'cashback',
    rateSummary: `${Number((config.cashback_bps / 100).toFixed(2))}% cashback`,
    capped,
  };
}
