import { describe, expect, it } from 'vitest';
import { CARD_REWARD_PRESETS, findRewardPreset } from '../data/cardRewardPresets';
import type { Category, Transaction } from '../db/repositories/types';
import {
  computeCardRewards,
  parseRewardConfig,
  serializeRewardConfig,
  type RewardConfig,
} from './rewards';

const CATEGORIES: Category[] = [
  { id: 'cat-food', name: 'Food', icon: 'utensils', kind: 'expense', sort_order: 0 },
  { id: 'cat-groceries', name: 'Groceries', icon: 'cart', kind: 'expense', sort_order: 1 },
  { id: 'cat-bills', name: 'Bills', icon: 'receipt', kind: 'expense', sort_order: 2 },
  { id: 'cat-transport', name: 'Transport', icon: 'car', kind: 'expense', sort_order: 3 },
  { id: 'cat-health', name: 'Health', icon: 'heart', kind: 'expense', sort_order: 4 },
  { id: 'cat-shopping', name: 'Shopping', icon: 'bag', kind: 'expense', sort_order: 5 },
  { id: 'cat-salary', name: 'Salary', icon: 'briefcase', kind: 'income', sort_order: 6 },
];

function makeTxn(
  id: string,
  overrides: Partial<Transaction> = {},
): Transaction {
  return {
    id,
    amount: 10000,
    kind: 'expense',
    account_id: 'acc-cc',
    to_account_id: null,
    category_id: 'cat-food',
    date: '2026-07-15',
    note: null,
    discount_rule_id: null,
    recurring_id: null,
    saved_item_id: null,
    ...overrides,
  };
}

describe('CARD_REWARD_PRESETS & findRewardPreset', () => {
  it('exposes all 8 PH card presets with unique IDs and valid configs', () => {
    expect(CARD_REWARD_PRESETS).toHaveLength(8);
    const ids = CARD_REWARD_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(8);
    expect(ids).toEqual([
      'maya-black',
      'maribank-credit',
      'bpi-rewards',
      'bpi-amore',
      'ub-rewards',
      'rcbc-flex',
      'metrobank-cashback',
      'bdo-shopmore',
    ]);

    for (const preset of CARD_REWARD_PRESETS) {
      const roundTripped = parseRewardConfig({
        reward_config: serializeRewardConfig(preset.config),
        points_rate: null,
      });
      expect(roundTripped).toEqual(preset.config);
    }
  });

  it('finds presets by id and returns null for missing or unknown ids', () => {
    expect(findRewardPreset('maya-black')?.label).toBe('Maya Black');
    expect(findRewardPreset('maribank-credit')?.config.cashback_bps).toBe(100);
    expect(findRewardPreset('unknown-card')).toBeNull();
    expect(findRewardPreset('')).toBeNull();
    expect(findRewardPreset(null)).toBeNull();
    expect(findRewardPreset(undefined)).toBeNull();
  });
});

describe('parseRewardConfig & serializeRewardConfig', () => {
  it('parses valid JSON configs for points, miles, and cashback', () => {
    const maya = findRewardPreset('maya-black')!.config;
    const raw = serializeRewardConfig(maya);
    expect(raw).toBeTypeOf('string');
    expect(parseRewardConfig({ reward_config: raw, points_rate: null })).toEqual(maya);

    const amore = findRewardPreset('bpi-amore')!.config;
    expect(
      parseRewardConfig({ reward_config: serializeRewardConfig(amore), points_rate: null }),
    ).toEqual(amore);
  });

  it('returns null for malformed JSON, non-objects, invalid kinds, and invalid earn rates', () => {
    expect(parseRewardConfig({ reward_config: '{bad-json', points_rate: 3500 })).toBeNull();
    expect(parseRewardConfig({ reward_config: '[]', points_rate: 3500 })).toBeNull();
    expect(parseRewardConfig({ reward_config: '"hello"', points_rate: 3500 })).toBeNull();

    expect(
      parseRewardConfig({
        reward_config: JSON.stringify({ kind: 'crypto', earn_rate_centavos: 1000 }),
        points_rate: null,
      }),
    ).toBeNull();

    // Points/miles require safe integer earn_rate_centavos > 0
    for (const badRate of [null, 0, -100, 35.5, '4000']) {
      expect(
        parseRewardConfig({
          reward_config: JSON.stringify({ kind: 'miles', earn_rate_centavos: badRate }),
          points_rate: null,
        }),
      ).toBeNull();
    }

    // Cashback requires safe integer cashback_bps in [0, 10000]
    for (const badBps of [null, -1, 10001, 1.5, '100']) {
      expect(
        parseRewardConfig({
          reward_config: JSON.stringify({ kind: 'cashback', cashback_bps: badBps }),
          points_rate: null,
        }),
      ).toBeNull();
    }
  });

  it('normalizes unit_label, preset_id, monthly_cap, and opposite rate field', () => {
    const parsed = parseRewardConfig({
      reward_config: JSON.stringify({
        preset_id: '  ',
        kind: 'miles',
        unit_label: '   ',
        earn_rate_centavos: 4000,
        cashback_bps: 999,
        monthly_cap: -5,
        category_rules: 'not-an-array',
      }),
      points_rate: null,
    });
    expect(parsed).toEqual({
      preset_id: null,
      kind: 'miles',
      unit_label: 'miles',
      earn_rate_centavos: 4000,
      cashback_bps: null,
      monthly_cap: null,
      category_rules: [],
    });
  });

  it('sanitizes category_rules by dropping invalid entries and keeping valid ones', () => {
    const pointsParsed = parseRewardConfig({
      reward_config: JSON.stringify({
        kind: 'points',
        earn_rate_centavos: 3000,
        category_rules: [
          null,
          'bad',
          { category_name: '   ' }, // missing both id & name
          { category_name: 'Food', multiplier: -1 }, // negative multiplier
          { category_name: 'Food', multiplier: '3' }, // non-number
          { category_name: 'Food', cashback_bps: 400 }, // wrong field for points
          { category_name: '  Shopping  ', multiplier: 3 },
          { category_id: 'cat-bills', category_name: '', multiplier: 0 },
        ],
      }),
      points_rate: null,
    });
    expect(pointsParsed?.category_rules).toEqual([
      { category_name: 'Shopping', multiplier: 3 },
      { category_id: 'cat-bills', category_name: '', multiplier: 0 },
    ]);

    const cashbackParsed = parseRewardConfig({
      reward_config: JSON.stringify({
        kind: 'cashback',
        cashback_bps: 30,
        category_rules: [
          { category_name: 'Food', cashback_bps: 400 },
          { category_name: 'Bills', cashback_bps: 0 },
          { category_name: 'TooHigh', cashback_bps: 10001 },
          { category_name: 'FloatBps', cashback_bps: 40.5 },
          { category_name: 'WrongKind', multiplier: 2 },
        ],
      }),
      points_rate: null,
    });
    expect(cashbackParsed?.category_rules).toEqual([
      { category_name: 'Food', cashback_bps: 400 },
      { category_name: 'Bills', cashback_bps: 0 },
    ]);
  });

  it('falls back to legacy points_rate when reward_config is null or whitespace', () => {
    expect(parseRewardConfig({ reward_config: null, points_rate: 3500 })).toEqual({
      preset_id: null,
      kind: 'points',
      unit_label: 'pts',
      earn_rate_centavos: 3500,
      cashback_bps: null,
      monthly_cap: null,
      category_rules: [],
    });
    expect(parseRewardConfig({ reward_config: '  ', points_rate: 5000 })).toEqual({
      preset_id: null,
      kind: 'points',
      unit_label: 'pts',
      earn_rate_centavos: 5000,
      cashback_bps: null,
      monthly_cap: null,
      category_rules: [],
    });
    expect(parseRewardConfig({ reward_config: null, points_rate: 0 })).toBeNull();
    expect(parseRewardConfig({ reward_config: null, points_rate: -10 })).toBeNull();
    expect(parseRewardConfig({ reward_config: null, points_rate: null })).toBeNull();
  });

  it('serializeRewardConfig returns null for null and JSON for non-null', () => {
    expect(serializeRewardConfig(null)).toBeNull();
    const cfg = findRewardPreset('bpi-rewards')!.config;
    expect(JSON.parse(serializeRewardConfig(cfg)!)).toEqual(cfg);
  });
});

describe('computeCardRewards', () => {
  it('returns null when config is null', () => {
    expect(computeCardRewards(null, [makeTxn('t1')], CATEGORIES, 'acc-cc', '2026-07')).toBeNull();
  });

  it('computes Maya Black 1 Maya Mile / ₱40 and supports bonus category multipliers', () => {
    const mayaBase = findRewardPreset('maya-black')!.config;
    const txns = [
      makeTxn('t1', { amount: 400000, category_id: 'cat-food' }), // ₱4,000 -> 100 miles
      makeTxn('t2', { amount: 11900, category_id: 'cat-shopping' }), // ₱119 -> total ₱4,119 -> floor(411900 / 4000) = 102
    ];
    expect(computeCardRewards(mayaBase, txns, CATEGORIES, 'acc-cc', '2026-07')).toEqual({
      kind: 'miles',
      earned: 102,
      unitLabel: 'Maya Miles',
      rateSummary: '1 Maya Miles / ₱40',
      capped: false,
    });

    const mayaBonus: RewardConfig = {
      ...mayaBase,
      category_rules: [{ category_name: 'Food', multiplier: 2 }],
    };
    // 400000 * 2 + 11900 = 811900 -> floor(811900 / 4000) = 202
    expect(computeCardRewards(mayaBonus, txns, CATEGORIES, 'acc-cc', '2026-07')?.earned).toBe(202);
  });

  it('computes MariBank Credit 1% cashback with Bills & Transport excluded and monthly cap enforced', () => {
    const mari = findRewardPreset('maribank-credit')!.config;

    const underCapTxns = [
      makeTxn('t1', { amount: 1000000, category_id: 'cat-food' }), // ₱10,000 -> ₱100 (10000c)
      makeTxn('t2', { amount: 500000, category_id: 'cat-bills' }), // excluded -> 0
      makeTxn('t3', { amount: 250000, category_id: 'cat-transport' }), // excluded -> 0
    ];
    expect(computeCardRewards(mari, underCapTxns, CATEGORIES, 'acc-cc', '2026-07')).toEqual({
      kind: 'cashback',
      earned: 10000,
      unitLabel: 'cashback',
      rateSummary: '1% cashback',
      capped: false,
    });

    // ₱350,000 Food spend -> raw ₱3,500 (350000c), capped at ₱3,000 (300000c)
    const overCapTxns = [makeTxn('t4', { amount: 35000000, category_id: 'cat-food' })];
    expect(computeCardRewards(mari, overCapTxns, CATEGORIES, 'acc-cc', '2026-07')).toEqual({
      kind: 'cashback',
      earned: 300000,
      unitLabel: 'cashback',
      rateSummary: '1% cashback',
      capped: true,
    });
  });

  it('computes BPI Amore tiered cashback (4% Food/Groceries, 1% Health/Bills, 0.3% base)', () => {
    const amore = findRewardPreset('bpi-amore')!.config;
    const txns = [
      makeTxn('t1', { amount: 100000, category_id: 'cat-food' }), // ₱1,000 @ 4% = ₱40 (4000c)
      makeTxn('t2', { amount: 50000, category_id: 'cat-groceries' }), // ₱500 @ 4% = ₱20 (2000c)
      makeTxn('t3', { amount: 100000, category_id: 'cat-health' }), // ₱1,000 @ 1% = ₱10 (1000c)
      makeTxn('t4', { amount: 100000, category_id: 'cat-shopping' }), // ₱1,000 @ 0.3% = ₱3 (300c)
    ];

    expect(computeCardRewards(amore, txns, CATEGORIES, 'acc-cc', '2026-07')).toEqual({
      kind: 'cashback',
      earned: 7300,
      unitLabel: 'cashback',
      rateSummary: '0.3% cashback',
      capped: false,
    });
  });

  it('handles zero-spend months and filters out non-expense, other-account, and other-month transactions', () => {
    const bpi = findRewardPreset('bpi-rewards')!.config;

    expect(computeCardRewards(bpi, [], CATEGORIES, 'acc-cc', '2026-07')).toEqual({
      kind: 'points',
      earned: 0,
      unitLabel: 'BPI pts',
      rateSummary: '1 BPI pts / ₱35',
      capped: false,
    });

    const noisyTxns = [
      makeTxn('t-income', { kind: 'income', amount: 500000, category_id: 'cat-salary' }),
      makeTxn('t-transfer', { kind: 'transfer', amount: 500000, category_id: null, to_account_id: 'acc-bank' }),
      makeTxn('t-payment-to-cc', {
        kind: 'transfer',
        account_id: 'acc-bank',
        to_account_id: 'acc-cc',
        amount: 500000,
        category_id: null,
      }),
      makeTxn('t-other-acc', { account_id: 'acc-other', amount: 500000 }),
      makeTxn('t-other-month', { date: '2026-06-30', amount: 500000 }),
      makeTxn('t-valid', { amount: 7000, category_id: 'cat-food' }), // ₱70 / ₱35 = 2 pts
    ];

    expect(computeCardRewards(bpi, noisyTxns, CATEGORIES, 'acc-cc', '2026-07')?.earned).toBe(2);
  });

  it('guards against binary float drift on fractional multipliers and supports category_id precedence', () => {
    const config: RewardConfig = {
      preset_id: null,
      kind: 'points',
      unit_label: 'pts',
      earn_rate_centavos: 3500,
      cashback_bps: null,
      monthly_cap: null,
      category_rules: [
        { category_id: 'cat-food', category_name: 'Food', multiplier: 1.1 },
        { category_name: 'groceries', multiplier: 1.25 },
      ],
    };

    // 10000 * 1.1 = 11000.000000000002 in IEEE-754; Math.round keeps exact 11000.
    // 2000 * 1.25 = 2500 -> weightedSpend = 13500 -> floor(13500 / 3500) = 3 pts.
    // Specifically test an exact threshold multiple where drift below integer would lose 1 point:
    // 35000 * 1.1 = 38500 (exact 11 * 3500) -> IEEE-754: 35000 * 1.1 === 38500.00000000001,
    // while 3000 * 1.1666666667 or 1000 * 1.4 = 1400, 2500 * 1.4 = 3500 (3500 / 3500 = 1).
    const driftTxns = [
      makeTxn('t1', { amount: 3182, category_id: 'cat-food' }), // round(3182 * 1.1) = 3500 -> 1 pt
    ];
    expect(computeCardRewards(config, driftTxns, CATEGORIES, 'acc-cc', '2026-07')?.earned).toBe(1);

    const mixedTxns = [
      makeTxn('t1', { amount: 3182, category_id: 'cat-food' }), // 3500
      makeTxn('t2', { amount: 2800, category_id: 'cat-groceries' }), // 2800 * 1.25 = 3500
    ];
    expect(computeCardRewards(config, mixedTxns, CATEGORIES, 'acc-cc', '2026-07')?.earned).toBe(2);
  });
});
