import type { RewardConfig } from '../domain/rewards';

export interface CardRewardPreset {
  id: string;
  label: string;
  summary: string;
  config: RewardConfig;
}

export const CARD_REWARD_PRESETS: readonly CardRewardPreset[] = [
  {
    id: 'maya-black',
    label: 'Maya Black',
    summary: '1 Maya Mile / ₱40',
    config: {
      preset_id: 'maya-black',
      kind: 'miles',
      unit_label: 'Maya Miles',
      earn_rate_centavos: 4000,
      cashback_bps: null,
      monthly_cap: null,
      category_rules: [],
    },
  },
  {
    id: 'maribank-credit',
    label: 'MariBank Credit',
    summary: '1% cashback · excl. Bills & Transport',
    config: {
      preset_id: 'maribank-credit',
      kind: 'cashback',
      unit_label: 'PHP',
      earn_rate_centavos: null,
      cashback_bps: 100,
      monthly_cap: 300000,
      category_rules: [
        { category_name: 'Bills', cashback_bps: 0 },
        { category_name: 'Transport', cashback_bps: 0 },
      ],
    },
  },
  {
    id: 'bpi-rewards',
    label: 'BPI Rewards',
    summary: '1 BPI pt / ₱35',
    config: {
      preset_id: 'bpi-rewards',
      kind: 'points',
      unit_label: 'BPI pts',
      earn_rate_centavos: 3500,
      cashback_bps: null,
      monthly_cap: null,
      category_rules: [],
    },
  },
  {
    id: 'bpi-amore',
    label: 'BPI Amore Cashback',
    summary: '4% Food/Groceries · 1% Health/Bills · 0.3% base',
    config: {
      preset_id: 'bpi-amore',
      kind: 'cashback',
      unit_label: 'PHP',
      earn_rate_centavos: null,
      cashback_bps: 30,
      monthly_cap: null,
      category_rules: [
        { category_name: 'Food', cashback_bps: 400 },
        { category_name: 'Groceries', cashback_bps: 400 },
        { category_name: 'Health', cashback_bps: 100 },
        { category_name: 'Bills', cashback_bps: 100 },
      ],
    },
  },
  {
    id: 'ub-rewards',
    label: 'UnionBank Rewards',
    summary: '1 pt / ₱30 · 3x Shopping & Food',
    config: {
      preset_id: 'ub-rewards',
      kind: 'points',
      unit_label: 'pts',
      earn_rate_centavos: 3000,
      cashback_bps: null,
      monthly_cap: null,
      category_rules: [
        { category_name: 'Shopping', multiplier: 3 },
        { category_name: 'Food', multiplier: 3 },
      ],
    },
  },
  {
    id: 'rcbc-flex',
    label: 'RCBC Flex / Black',
    summary: '1 pt / ₱36 · 2x Food & Shopping',
    config: {
      preset_id: 'rcbc-flex',
      kind: 'points',
      unit_label: 'pts',
      earn_rate_centavos: 3600,
      cashback_bps: null,
      monthly_cap: null,
      category_rules: [
        { category_name: 'Food', multiplier: 2 },
        { category_name: 'Shopping', multiplier: 2 },
      ],
    },
  },
  {
    id: 'metrobank-cashback',
    label: 'Metrobank Cashback',
    summary: '5% Food/Groceries/Bills · 0.2% base',
    config: {
      preset_id: 'metrobank-cashback',
      kind: 'cashback',
      unit_label: 'PHP',
      earn_rate_centavos: null,
      cashback_bps: 20,
      monthly_cap: null,
      category_rules: [
        { category_name: 'Food', cashback_bps: 500 },
        { category_name: 'Groceries', cashback_bps: 500 },
        { category_name: 'Bills', cashback_bps: 500 },
      ],
    },
  },
  {
    id: 'bdo-shopmore',
    label: 'BDO ShopMore',
    summary: '1 Peso pt / ₱200',
    config: {
      preset_id: 'bdo-shopmore',
      kind: 'points',
      unit_label: 'Peso pts',
      earn_rate_centavos: 20000,
      cashback_bps: null,
      monthly_cap: null,
      category_rules: [],
    },
  },
];

export function findRewardPreset(id: string | null | undefined): CardRewardPreset | null {
  if (!id) return null;
  return CARD_REWARD_PRESETS.find((p) => p.id === id) ?? null;
}
