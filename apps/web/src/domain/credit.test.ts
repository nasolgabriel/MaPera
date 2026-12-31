import { describe, it, expect } from 'vitest';
import { findRewardPreset } from '../data/cardRewardPresets';
import type { Account, Category, Transaction } from '../db/repositories/types';
import {
  amountOwed,
  cardHealth,
  cardPayments,
  cardSpend,
  estimatedInterest,
  hasFailingCheck,
  incomeShare,
  paidInFull,
  points,
  previousMonth,
  statementBalance,
  statementDueDate,
  utilization,
} from './credit';
import { serializeRewardConfig } from './rewards';
import { cashFlow, expenses } from './stats';

function acc(id: string, type: Account['type'], extra: Partial<Account> = {}): Account {
  return {
    id, name: id, type, starting_balance: 0, essence_color: '#B3282D',
    archived: false, credit_limit: null, statement_day: null, due_day: null, points_rate: null,
    ...extra,
  };
}

function txn(p: Partial<Transaction> & Pick<Transaction, 'id' | 'amount' | 'kind' | 'account_id' | 'date'>): Transaction {
  return {
    to_account_id: null, category_id: null, note: null,
    discount_rule_id: null, recurring_id: null, saved_item_id: null,
    ...p,
  };
}

const card = acc('card', 'credit_card', { credit_limit: 3000000, statement_day: 15, points_rate: 2500 });
const cash = acc('cash', 'cash');
const bank = acc('bank', 'bank');
const accounts = [card, cash, bank];

const ledger: Transaction[] = [
  txn({ id: 'inc-7', amount: 2000000, kind: 'income', account_id: 'bank', date: '2026-07-01' }),
  txn({ id: 'jun-1', amount: 489000, kind: 'expense', account_id: 'card', date: '2026-06-10' }),
  txn({ id: 'jun-2', amount: 120000, kind: 'expense', account_id: 'card', date: '2026-06-24' }),
  txn({ id: 'jul-1', amount: 420000, kind: 'expense', account_id: 'card', date: '2026-07-08' }),
  txn({ id: 'pay-7', amount: 489000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-07-05' }),
];

describe('owed & utilization (§8.6)', () => {
  it('owed is the card balance with the sign flipped', () => {
    expect(amountOwed(card, ledger)).toBe(540000);
  });

  it('an overpaid card reports a negative owed rather than clamping to zero', () => {
    const overpaid = [
      txn({ id: 'e', amount: 100000, kind: 'expense', account_id: 'card', date: '2026-07-02' }),
      txn({ id: 'p', amount: 150000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-07-03' }),
    ];
    expect(amountOwed(card, overpaid)).toBe(-50000);
  });

  it('utilization = owed / credit_limit × 100 and clamps overpayments to 0%', () => {
    expect(utilization(540000, 3000000)).toBeCloseTo(18);
    expect(utilization(-50000, 3000000)).toBe(0);
    expect(utilization(0, 3000000)).toBe(0);
  });

  it('returns null without a positive credit limit (§8.7 zero-guard, never NaN/Infinity · BUG-023)', () => {
    expect(utilization(540000, null)).toBeNull();
    expect(utilization(540000, 0)).toBeNull();
    expect(utilization(540000, -100000)).toBeNull();
  });
});

describe('card spend, income share & points (§8.6)', () => {
  it('card_spend counts only expenses charged to the card in month t', () => {
    expect(cardSpend(card, ledger, '2026-07')).toBe(420000);
    expect(cardSpend(card, ledger, '2026-06')).toBe(609000);
  });

  it('income_share = card_spend / I(t) × 100', () => {
    expect(incomeShare(420000, 2000000)).toBeCloseTo(21);
  });

  it('income_share is null in a zero-income month (§8.7)', () => {
    expect(incomeShare(420000, 0)).toBeNull();
  });

  it('points = floor(card_spend / peso_per_point)', () => {
    expect(points(420000, 2500)).toBe(168);
    expect(points(421000, 2500)).toBe(168);
  });

  it('points is null without a rate — a card that earns none shows "—", not 0', () => {
    expect(points(420000, null)).toBeNull();
    expect(points(420000, 0)).toBeNull();
  });
});

describe('statement balance & paid_in_full (§8.6)', () => {
  it('previousMonth crosses a year boundary', () => {
    expect(previousMonth('2026-07')).toBe('2026-06');
    expect(previousMonth('2026-01')).toBe('2025-12');
  });

  it('statement_balance snapshots what was owed on the statement day', () => {
    expect(statementBalance(card, ledger, '2026-06')).toBe(489000);
  });

  it('falls back to the month-end when the card has no statement day', () => {
    const noDay = acc('card', 'credit_card', { credit_limit: 3000000 });
    expect(statementBalance(noDay, ledger, '2026-06')).toBe(609000);
  });

  it('payments count transfers into the card only', () => {
    expect(cardPayments(card, ledger, '2026-07')).toBe(489000);
    expect(cardPayments(card, ledger, '2026-06')).toBe(0);
  });

  it('paid_in_full compares this month’s payments against last month’s statement', () => {
    expect(paidInFull(card, ledger, '2026-07')).toBe(true);
  });

  it('a short payment is not paid in full', () => {
    const short = ledger.map((t) => (t.id === 'pay-7' ? { ...t, amount: 400000 } : t));
    expect(paidInFull(card, short, '2026-07')).toBe(false);
  });

  it('a month with nothing owed last statement is vacuously paid in full', () => {
    expect(paidInFull(card, ledger, '2026-06')).toBe(true);
  });
});

describe('interest warning (§7.8)', () => {
  it('sizes the charge off the unpaid balance', () => {
    expect(estimatedInterest(540000)).toBe(18900);
  });

  it('returns null when nothing is owed (BUG-030)', () => {
    expect(estimatedInterest(0)).toBeNull();
    expect(estimatedInterest(-50000)).toBeNull();
  });
});

describe('cardHealth — the three §7.8 checks', () => {
  it('reports every §8.6 figure and flags a healthy card', () => {
    const h = cardHealth(card, accounts, ledger, '2026-07');
    expect(h.owed).toBe(540000);
    expect(h.utilization).toBeCloseTo(18);
    expect(h.cardSpend).toBe(420000);
    expect(h.incomeShare).toBeCloseTo(21);
    expect(h.points).toBe(168);
    expect(h.previousMonth).toBe('2026-06');
    expect(h.previousStatement).toBe(489000);
    expect(h.payments).toBe(489000);
    expect(h.paidInFull).toBe(true);
    expect(h.estimatedInterest).toBeNull();
    expect(h.checks).toEqual({ utilization: 'ok', incomeShare: 'ok', paidInFull: 'ok' });
    expect(h.healthy).toBe(true);
  });

  it('turns red when utilization runs past 30%', () => {
    const heavy = [...ledger, txn({ id: 'big', amount: 900000, kind: 'expense', account_id: 'card', date: '2026-07-12' })];
    const h = cardHealth(card, accounts, heavy, '2026-07');
    expect(h.checks.utilization).toBe('bad');
    expect(h.healthy).toBe(false);
  });

  it('turns red when card spend passes 30% of income', () => {
    const heavy = [...ledger, txn({ id: 'big', amount: 300000, kind: 'expense', account_id: 'card', date: '2026-07-12' })];
    const h = cardHealth(card, accounts, heavy, '2026-07');
    expect(h.checks.incomeShare).toBe('bad');
    expect(h.healthy).toBe(false);
  });

  it('turns red and estimates interest when the statement was not cleared', () => {
    const unpaid = ledger.filter((t) => t.id !== 'pay-7');
    const h = cardHealth(card, accounts, unpaid, '2026-07');
    expect(h.checks.paidInFull).toBe('bad');
    expect(h.healthy).toBe(false);
    expect(h.estimatedInterest).toBe(Math.round(h.owed * 0.035));
  });

  it('an unmeasurable check is "unknown", never a green one', () => {
    const noLimit = acc('card', 'credit_card', { statement_day: 15 });
    const h = cardHealth(noLimit, [noLimit, cash, bank], ledger.filter((t) => t.kind !== 'income'), '2026-07');
    expect(h.utilization).toBeNull();
    expect(h.checks.utilization).toBe('unknown');
    expect(h.checks.incomeShare).toBe('unknown');
    expect(h.healthy).toBe(false);
  });
});

describe('invariant 8 — a card bill payment changes neither E nor cash_flow', () => {
  it('holds when the payment is added to the ledger', () => {
    const before = ledger.filter((t) => t.id !== 'pay-7');
    const after = ledger;

    expect(expenses(accounts, after, '2026-07')).toBe(expenses(accounts, before, '2026-07'));
    expect(cashFlow(accounts, after, '2026-07')).toBe(cashFlow(accounts, before, '2026-07'));
    expect(amountOwed(card, before) - amountOwed(card, after)).toBe(489000);
  });
});

describe('billing-cycle payments, due_day pending state & overpayment clamp (R1)', () => {
  it('counts payments across (prevCutoff, currentCutoff] including early post-cutoff and split partial payments without double-counting', () => {
    const cycleTxns: Transaction[] = [
      txn({ id: 'inc-7', amount: 3000000, kind: 'income', account_id: 'bank', date: '2026-07-01' }),
      txn({ id: 'chg-1', amount: 489000, kind: 'expense', account_id: 'card', date: '2026-06-10' }),
      // Exactly on prevCutoff (2026-06-15): belongs to June cycle, excluded from July
      txn({ id: 'pay-prev-cutoff', amount: 100000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-06-15' }),
      // Right after prevCutoff (2026-06-16): belongs to July cycle
      txn({ id: 'pay-early', amount: 189000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-06-16' }),
      // Second partial payment in July
      txn({ id: 'pay-mid', amount: 200000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-07-04' }),
      // Exactly on currentCutoff (2026-07-15): included in July cycle, excluded from August
      txn({ id: 'pay-curr-cutoff', amount: 100000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-07-15' }),
      // After currentCutoff (2026-07-16): belongs to August cycle
      txn({ id: 'pay-next-cycle', amount: 50000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-07-16' }),
    ];

    expect(cardPayments(card, cycleTxns, '2026-06')).toBe(100000);
    expect(cardPayments(card, cycleTxns, '2026-07')).toBe(489000);
    expect(cardPayments(card, cycleTxns, '2026-08')).toBe(50000);
    expect(
      cardPayments(card, cycleTxns, '2026-06') +
        cardPayments(card, cycleTxns, '2026-07') +
        cardPayments(card, cycleTxns, '2026-08'),
    ).toBe(100000 + 189000 + 200000 + 100000 + 50000);

    // Note: pay-prev-cutoff reduced June statement balance from 489000 to 389000;
    // July cycle payments (489000) clear it.
    expect(paidInFull(card, cycleTxns, '2026-07')).toBe(true);
  });

  it('falls back to calendar month (prevEOM, currentEOM] when statement_day is null', () => {
    const noCutoffCard = acc('card', 'credit_card', { credit_limit: 3000000, statement_day: null });
    const txns: Transaction[] = [
      txn({ id: 'p-jun-eom', amount: 100000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-06-30' }),
      txn({ id: 'p-jul-1', amount: 120000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-07-01' }),
      txn({ id: 'p-jul-eom', amount: 80000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-07-31' }),
    ];

    expect(cardPayments(noCutoffCard, txns, '2026-06')).toBe(100000);
    expect(cardPayments(noCutoffCard, txns, '2026-07')).toBe(200000);
  });

  it('computes statementDueDate for normal, due_day > statement_day, short-month collision, and null due_day', () => {
    // Normal: due_day <= statement_day -> viewed month
    const standard = acc('c1', 'credit_card', { statement_day: 15, due_day: 5 });
    expect(statementDueDate(standard, '2026-07')).toBe('2026-07-05');

    // due_day > statement_day -> due in prev month after prev cutoff
    const sameMonthDue = acc('c2', 'credit_card', { statement_day: 5, due_day: 25 });
    expect(statementDueDate(sameMonthDue, '2026-07')).toBe('2026-06-25');

    // Short-month clamping collision: statement_day=29, due_day=30 in March 2026
    // prev month Feb 2026 clamps both to 2026-02-28, so dueDate falls forward into 2026-03-30
    const collision = acc('c3', 'credit_card', { statement_day: 29, due_day: 30 });
    expect(statementDueDate(collision, '2026-03')).toBe('2026-03-30');
    // In non-colliding months (April 2026, prev = March 2026), dueDate stays 2026-03-30
    expect(statementDueDate(collision, '2026-04')).toBe('2026-03-30');

    // Null due_day -> end of viewed month
    const noDueDay = acc('c4', 'credit_card', { statement_day: 15, due_day: null });
    expect(statementDueDate(noDueDay, '2026-02')).toBe('2026-02-28');
    expect(statementDueDate(noDueDay, '2026-07')).toBe('2026-07-31');
  });

  it('marks unpaid statement as pending on or before dueDate and bad after dueDate', () => {
    const dueCard = acc('card', 'credit_card', {
      credit_limit: 3000000,
      statement_day: 15,
      due_day: 5,
    });
    const txns: Transaction[] = [
      txn({ id: 'inc-7', amount: 3000000, kind: 'income', account_id: 'bank', date: '2026-07-01' }),
      txn({ id: 'chg-jun', amount: 400000, kind: 'expense', account_id: 'card', date: '2026-06-10' }),
      txn({ id: 'pay-part', amount: 150000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-07-02' }),
    ];

    const onDueDate = cardHealth(dueCard, [dueCard, cash, bank], txns, '2026-07', undefined, '2026-07-05');
    expect(onDueDate.dueDate).toBe('2026-07-05');
    expect(onDueDate.remainingStatement).toBe(250000);
    expect(onDueDate.paidInFull).toBe(false);
    expect(onDueDate.checks.paidInFull).toBe('pending');
    expect(onDueDate.estimatedInterest).toBeNull();
    expect(onDueDate.healthy).toBe(false);
    expect(hasFailingCheck(onDueDate)).toBe(false);

    const pastDueDate = cardHealth(dueCard, [dueCard, cash, bank], txns, '2026-07', undefined, '2026-07-06');
    expect(pastDueDate.checks.paidInFull).toBe('bad');
    expect(pastDueDate.estimatedInterest).toBe(Math.round(250000 * 0.035));
    expect(pastDueDate.healthy).toBe(false);
    expect(hasFailingCheck(pastDueDate)).toBe(true);

    // Null due_day uses end-of-month fallback for pending vs bad
    const eomCard = acc('card', 'credit_card', {
      credit_limit: 3000000,
      statement_day: 15,
      due_day: null,
    });
    const beforeEom = cardHealth(eomCard, [eomCard, cash, bank], txns, '2026-07', undefined, '2026-07-31');
    expect(beforeEom.dueDate).toBe('2026-07-31');
    expect(beforeEom.checks.paidInFull).toBe('pending');
    expect(beforeEom.estimatedInterest).toBeNull();

    const afterEom = cardHealth(eomCard, [eomCard, cash, bank], txns, '2026-07', undefined, '2026-08-01');
    expect(afterEom.checks.paidInFull).toBe('bad');
    expect(afterEom.estimatedInterest).not.toBeNull();

    // Omitting today keeps deterministic 'bad' when unpaid
    const omittedToday = cardHealth(dueCard, [dueCard, cash, bank], txns, '2026-07');
    expect(omittedToday.checks.paidInFull).toBe('bad');
    expect(omittedToday.estimatedInterest).not.toBeNull();
  });

  it('preserves negative owed for overpaid cards while clamping cardHealth utilization to 0%', () => {
    const txns: Transaction[] = [
      txn({ id: 'inc-7', amount: 2000000, kind: 'income', account_id: 'bank', date: '2026-07-01' }),
      txn({ id: 'chg', amount: 100000, kind: 'expense', account_id: 'card', date: '2026-07-02' }),
      txn({ id: 'overpay', amount: 150000, kind: 'transfer', account_id: 'cash', to_account_id: 'card', date: '2026-07-03' }),
    ];

    const h = cardHealth(card, accounts, txns, '2026-07', undefined, '2026-07-10');
    expect(h.owed).toBe(-50000);
    expect(h.utilization).toBe(0);
    expect(h.checks.utilization).toBe('ok');
    expect(h.remainingStatement).toBe(0);
    expect(h.paidInFull).toBe(true);
    expect(h.estimatedInterest).toBeNull();
    expect(h.healthy).toBe(true);
  });

  it('computes reward summary from reward_config and falls back to legacy points_rate', () => {
    const categories: Category[] = [
      { id: 'cat-food', name: 'Food', icon: 'utensils', kind: 'expense', sort_order: 0 },
      { id: 'cat-bills', name: 'Bills', icon: 'receipt', kind: 'expense', sort_order: 1 },
    ];
    const mariCard = acc('card-mari', 'credit_card', {
      credit_limit: 5000000,
      statement_day: 15,
      due_day: 5,
      reward_config: serializeRewardConfig(findRewardPreset('maribank-credit')!.config),
    });
    const txns: Transaction[] = [
      txn({ id: 'inc-7', amount: 5000000, kind: 'income', account_id: 'bank', date: '2026-07-01' }),
      txn({ id: 'e-food', amount: 200000, kind: 'expense', account_id: 'card-mari', category_id: 'cat-food', date: '2026-07-05' }),
      txn({ id: 'e-bills', amount: 300000, kind: 'expense', account_id: 'card-mari', category_id: 'cat-bills', date: '2026-07-06' }),
    ];

    const mariHealth = cardHealth(
      mariCard,
      [mariCard, cash, bank],
      txns,
      '2026-07',
      undefined,
      '2026-07-10',
      categories,
    );
    expect(mariHealth.reward).toEqual({
      kind: 'cashback',
      earned: 2000, // 1% of ₱2,000 Food; Bills excluded
      unitLabel: 'cashback',
      rateSummary: '1% cashback',
      capped: false,
    });

    // Legacy points_rate fallback (card has points_rate: 2500 and no reward_config)
    const legacyHealth = cardHealth(card, accounts, ledger, '2026-07', undefined, '2026-07-10', categories);
    expect(legacyHealth.reward).toEqual({
      kind: 'points',
      earned: 168,
      unitLabel: 'pts',
      rateSummary: '1 pts / ₱25',
      capped: false,
    });
  });
});
