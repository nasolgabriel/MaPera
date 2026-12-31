import { describe, expect, it } from 'vitest';
import { isFreshLedger, parsePesoInputToCentavos, splitStarterBudget } from './onboarding';
import type { Account, BalanceAdjustment, Budget, Transaction } from '../db/repositories/types';

function makeAccount(id: string): Account {
  return {
    id,
    name: id,
    type: 'cash',
    starting_balance: 0,
    essence_color: '#1E3A6E',
    archived: false,
    credit_limit: null,
    statement_day: null,
    due_day: null,
    points_rate: null,
  };
}

function makeTxn(id: string): Transaction {
  return {
    id,
    amount: 10000,
    kind: 'expense',
    account_id: 'acc-cash',
    to_account_id: null,
    category_id: 'cat-food',
    date: '2026-07-01',
    note: null,
    discount_rule_id: null,
    recurring_id: null,
    saved_item_id: null,
  };
}

function makeBudget(id: string): Budget {
  return {
    id,
    category_id: 'cat-food',
    month: '2026-07',
    cap_amount: 500000,
  };
}

function makeAdjustment(id: string): BalanceAdjustment {
  return {
    id,
    account_id: 'acc-cash',
    date: '2026-07-02',
    previous_balance: 0,
    actual_balance: 5000,
    delta: 5000,
    reason: 'cash_count',
    note: null,
  };
}

describe('isFreshLedger', () => {
  it('returns true for an empty ledger and for seedStarterDefaults shape (1 account, 0 txns, 0 budgets)', () => {
    expect(isFreshLedger([], [], [])).toBe(true);
    expect(isFreshLedger([makeAccount('acc-cash')], [], [])).toBe(true);
  });

  it('returns false when transactions, budgets, balance adjustments, or more than 1 account exist', () => {
    expect(isFreshLedger([makeAccount('acc-cash')], [makeTxn('t1')], [])).toBe(false);
    expect(isFreshLedger([makeAccount('acc-cash')], [], [makeBudget('b1')])).toBe(false);
    expect(isFreshLedger([makeAccount('acc-cash')], [], [], [makeAdjustment('adj-1')])).toBe(false);
    expect(isFreshLedger([makeAccount('acc-cash'), makeAccount('acc-bank')], [], [])).toBe(false);
    expect(
      isFreshLedger(
        [makeAccount('acc-cash'), makeAccount('acc-bank')],
        [makeTxn('t1'), makeTxn('t2'), makeTxn('t3')],
        [makeBudget('b1'), makeBudget('b2')],
      ),
    ).toBe(false);
  });
});

describe('splitStarterBudget', () => {
  it('splits 50/30/20 into cat-food, cat-bills, cat-shopping with exact centavo conservation', () => {
    expect(splitStarterBudget(1000000)).toEqual([
      { categoryId: 'cat-food', amount: 500000 },
      { categoryId: 'cat-bills', amount: 300000 },
      { categoryId: 'cat-shopping', amount: 200000 },
    ]);

    for (const total of [0, 1, 1000000, 1000001, 33333]) {
      const buckets = splitStarterBudget(total);
      expect(buckets.map((b) => b.categoryId)).toEqual(['cat-food', 'cat-bills', 'cat-shopping']);
      const sum = buckets.reduce((acc, b) => acc + b.amount, 0);
      expect(sum).toBe(total);
      for (const b of buckets) {
        expect(Number.isInteger(b.amount)).toBe(true);
        expect(b.amount).toBeGreaterThanOrEqual(0);
      }
    }

    expect(splitStarterBudget(1000001)).toEqual([
      { categoryId: 'cat-food', amount: 500001 },
      { categoryId: 'cat-bills', amount: 300000 },
      { categoryId: 'cat-shopping', amount: 200000 },
    ]);

    expect(splitStarterBudget(33333)).toEqual([
      { categoryId: 'cat-food', amount: 16668 },
      { categoryId: 'cat-bills', amount: 9999 },
      { categoryId: 'cat-shopping', amount: 6666 },
    ]);
  });

  it('clamps negative and non-finite inputs to 0', () => {
    expect(splitStarterBudget(-500)).toEqual([
      { categoryId: 'cat-food', amount: 0 },
      { categoryId: 'cat-bills', amount: 0 },
      { categoryId: 'cat-shopping', amount: 0 },
    ]);
    expect(splitStarterBudget(Number.NaN)).toEqual([
      { categoryId: 'cat-food', amount: 0 },
      { categoryId: 'cat-bills', amount: 0 },
      { categoryId: 'cat-shopping', amount: 0 },
    ]);
  });
});

describe('parsePesoInputToCentavos', () => {
  it('parses whole pesos, commas, currency prefixes, leading decimals, and zero', () => {
    expect(parsePesoInputToCentavos('1500')).toBe(150000);
    expect(parsePesoInputToCentavos('1,500')).toBe(150000);
    expect(parsePesoInputToCentavos('1500.5')).toBe(150050);
    expect(parsePesoInputToCentavos('1500.50')).toBe(150050);
    expect(parsePesoInputToCentavos('12,345.50')).toBe(1234550);
    expect(parsePesoInputToCentavos('₱ 2,500')).toBe(250000);
    expect(parsePesoInputToCentavos('₱ 2,500.25')).toBe(250025);
    expect(parsePesoInputToCentavos('PHP 99.99')).toBe(9999);
    expect(parsePesoInputToCentavos('.50')).toBe(50);
    expect(parsePesoInputToCentavos('0')).toBe(0);
  });

  it('rejects empty/whitespace, negatives, > 2 decimals, non-numeric text, and unsafe integers', () => {
    expect(parsePesoInputToCentavos('')).toBeNull();
    expect(parsePesoInputToCentavos('   ')).toBeNull();
    expect(parsePesoInputToCentavos('₱')).toBeNull();
    expect(parsePesoInputToCentavos('.')).toBeNull();
    expect(parsePesoInputToCentavos('-100')).toBeNull();
    expect(parsePesoInputToCentavos('₱ -100')).toBeNull();
    expect(parsePesoInputToCentavos('10.123')).toBeNull();
    expect(parsePesoInputToCentavos('abc')).toBeNull();
    expect(parsePesoInputToCentavos('9999999999999999')).toBeNull();
  });
});
