import { describe, expect, it } from 'vitest';
import type { Account, BalanceAdjustment, Transaction } from '../db/repositories/types';
import {
  accountAdjustmentsSummary,
  daysBetweenISO,
  defaultAdjustmentReason,
  impliedApyPct,
  periodChangePct,
  previewAdjustment,
  totalInterestEarned,
} from './adjustments';
import { buildBackupPayload, parseBackupPayload } from './backup';
import { accountBalance, allAccountBalances, cashFlow, expenses, income, netSavingsFlow, totalSaved } from './stats';
import { accountGrowthSeries, accountSeries, savingsSeries } from './statistics';

const maya: Account = {
  id: 'acc-maya',
  name: 'Maya Savings',
  type: 'ewallet',
  starting_balance: 1_000_000, // ₱10,000.00
  essence_color: '#E8641B',
  archived: false,
  credit_limit: null,
  statement_day: null,
  due_day: null,
  points_rate: null,
};

const cash: Account = {
  id: 'acc-cash',
  name: 'Cash',
  type: 'cash',
  starting_balance: 500_000, // ₱5,000.00
  essence_color: '#1E3A6E',
  archived: false,
  credit_limit: null,
  statement_day: null,
  due_day: null,
  points_rate: null,
};

const adj = (overrides: Partial<BalanceAdjustment>): BalanceAdjustment => ({
  id: 'adj-1',
  account_id: 'acc-maya',
  date: '2026-07-01',
  previous_balance: 1_000_000,
  actual_balance: 1_003_400,
  delta: 3_400,
  reason: 'interest',
  note: null,
  ...overrides,
});

describe('balance adjustment math', () => {
  it('computes days between ISO dates and implied effective APY accurately', () => {
    expect(daysBetweenISO('2026-07-01', '2026-07-31')).toBe(30);
    expect(daysBetweenISO('2026-07-31', '2026-07-31')).toBe(0);

    // ₱10,000 earning ₱34.00 over 30 days => (1 + 0.0034)^(365/30) - 1 ≈ 4.215%
    const apy = impliedApyPct(1_000_000, 3_400, 30);
    expect(apy).not.toBeNull();
    expect(apy!).toBeCloseTo(4.215, 2);

    expect(impliedApyPct(1_000_000, -500, 30)).toBeNull();
    expect(impliedApyPct(0, 500, 30)).toBeNull();
    expect(impliedApyPct(1_000_000, 500, 0)).toBeNull();
  });

  it('picks sensible default reasons per account type and delta sign', () => {
    expect(defaultAdjustmentReason(maya, 3_400)).toBe('interest');
    expect(defaultAdjustmentReason(maya, -1_500)).toBe('fee_tax');
    expect(defaultAdjustmentReason(cash, -2_000)).toBe('cash_count');
    expect(
      defaultAdjustmentReason({ ...cash, id: 'acc-cc', type: 'credit_card' }, -100),
    ).toBe('correction');
  });

  it('builds live previews with period % and implied yield from prior adjustment', () => {
    const prior = adj({ id: 'adj-prev', date: '2026-07-01', delta: 2_000 });
    const preview = previewAdjustment(maya, 1_002_000, 1_005_400, '2026-07-31', 'interest', [prior]);

    expect(preview.delta).toBe(3_400);
    expect(preview.previousDate).toBe('2026-07-01');
    expect(preview.daysSinceLast).toBe(30);
    expect(preview.periodPct).toBeCloseTo(periodChangePct(1_002_000, 3_400)!, 6);
    expect(preview.impliedApyPct).not.toBeNull();
    expect(preview.impliedApyPct!).toBeGreaterThan(4);
  });

  it('summarizes interest earned, fees/tax, and net adjustments per account and overall', () => {
    const rows: BalanceAdjustment[] = [
      adj({ id: 'a1', date: '2026-07-15', delta: 4_000, reason: 'interest' }),
      adj({ id: 'a2', date: '2026-07-31', delta: -800, reason: 'fee_tax' }),
      adj({ id: 'a3', date: '2026-08-31', delta: 4_500, reason: 'interest' }),
      adj({ id: 'a4', account_id: 'acc-cash', date: '2026-08-31', delta: -500, reason: 'cash_count' }),
    ];

    const july = accountAdjustmentsSummary('acc-maya', rows, '2026-07');
    expect(july).toEqual({
      interestEarned: 4_000,
      feesAndTax: 800,
      netAdjustments: 3_200,
      count: 2,
      lastDate: '2026-07-31',
    });

    expect(totalInterestEarned([maya, cash], rows)).toBe(8_500);
    expect(totalInterestEarned([maya, cash], rows, '2026-08')).toBe(4_500);
  });
});

describe('ledger & stats isolation', () => {
  const txns: Transaction[] = [
    {
      id: 't-inc',
      amount: 100_000,
      kind: 'income',
      account_id: 'acc-cash',
      to_account_id: null,
      category_id: null,
      date: '2026-07-01',
      note: 'Salary',
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    },
    {
      id: 't-save',
      amount: 20_000,
      kind: 'transfer',
      account_id: 'acc-cash',
      to_account_id: 'acc-maya',
      category_id: null,
      date: '2026-07-05',
      note: 'Deposit',
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    },
  ];
  const adjs: BalanceAdjustment[] = [
    adj({ id: 'a-int', date: '2026-07-31', previous_balance: 1_020_000, actual_balance: 1_025_000, delta: 5_000 }),
  ];

  it('updates account balances and savings series without changing income, expenses, cashflow, or savings flow', () => {
    expect(accountBalance(maya, txns)).toBe(1_020_000);
    expect(accountBalance(maya, txns, adjs)).toBe(1_025_000);
    expect(allAccountBalances([maya, cash], txns, adjs).get('acc-maya')).toBe(1_025_000);
    expect(totalSaved([maya, cash], txns, adjs)).toBe(1_025_000);

    // Budget/cashflow metrics do not include balance adjustments
    expect(income([maya, cash], txns, '2026-07')).toBe(100_000);
    expect(expenses([maya, cash], txns, '2026-07')).toBe(0);
    expect(cashFlow([maya, cash], txns, '2026-07')).toBe(100_000);
    expect(netSavingsFlow([maya, cash], txns, '2026-07')).toBe(20_000);

    // Historical charts include adjustments from their month onward
    const sSeries = savingsSeries([maya, cash], txns, ['2026-06', '2026-07', '2026-08'], '2026-08', adjs);
    expect(sSeries.map((p) => p.value)).toEqual([1_000_000, 1_025_000, 1_025_000]);

    const aSeries = accountSeries(maya, txns, ['2026-06', '2026-07'], '2026-07', adjs);
    expect(aSeries.map((p) => p.value)).toEqual([1_000_000, 1_025_000]);

    const growth = accountGrowthSeries([maya, cash], txns, ['2026-06', '2026-07'], '2026-07', adjs);
    expect(growth[0]!.points.map((p) => p.value)).toEqual([1_000_000, 1_025_000]);
  });

  it('round-trips balance_adjustments in backups and accepts legacy backups without it', () => {
    const payload = buildBackupPayload(
      {
        accounts: [maya],
        categories: [],
        transactions: [],
        budgets: [],
        goals: [],
        recurring: [],
        saved_items: [],
        split_presets: [],
        investment_values: [],
        discount_logs: [],
        sweeps: [],
        balance_adjustments: adjs,
      },
      '2026-07-31T00:00:00.000Z',
    );
    const parsed = parseBackupPayload(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload.tables.balance_adjustments).toEqual(adjs);
      expect(parsed.summary.balance_adjustments).toBe(1);
    }

    // Legacy backup omitting balance_adjustments still restores cleanly
    const legacy = JSON.parse(JSON.stringify(payload));
    delete legacy.tables.balance_adjustments;
    const legacyParsed = parseBackupPayload(JSON.stringify(legacy));
    expect(legacyParsed.ok).toBe(true);
    if (legacyParsed.ok) {
      expect(legacyParsed.payload.tables.balance_adjustments).toEqual([]);
      expect(legacyParsed.summary.balance_adjustments).toBe(0);
    }
  });
});
