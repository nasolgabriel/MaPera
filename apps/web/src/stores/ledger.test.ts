import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { createSqlJsDriver } from '../db/drivers/sqljsDriver';
import type { SqlDriver } from '../db/driver';
import { seed } from '../db/seed';
import { createAccountsRepo, DUPLICATE_ACCOUNT_ERROR } from '../db/repositories/accountsRepo';
import { createGoalsRepo } from '../db/repositories/goalsRepo';
import { createInvestmentValuesRepo } from '../db/repositories/investmentValuesRepo';
import { createRecurringRepo } from '../db/repositories/recurringRepo';
import { createSavedItemsRepo } from '../db/repositories/savedItemsRepo';
import { createDiscountLogsRepo } from '../db/repositories/discountLogsRepo';
import { createBudgetsRepo } from '../db/repositories/budgetsRepo';
import { createSweepsRepo } from '../db/repositories/sweepsRepo';
import { createTransactionsRepo } from '../db/repositories/transactionsRepo';
import { cashFlow, expenses, totalBalance, sNet } from '../domain/stats';
import type { Goal, Recurring } from '../db/repositories/types';
import type { RecurringTemplate } from '../domain/dues';
import { parsePresetBuckets } from '../domain/split';
import { findRewardPreset } from '../data/cardRewardPresets';
import { hasFailingCheck } from '../domain/credit';
import { serializeRewardConfig } from '../domain/rewards';
import { pinSeedClock } from '../test/seedClock';

const { dbRef } = vi.hoisted(() => ({ dbRef: { current: null as SqlDriver | null } }));
vi.mock('../db', () => ({ getDb: async () => dbRef.current }));

import { useLedgerStore } from './ledger';

const MONTH = '2026-07';

pinSeedClock();

async function snapshot() {
  const accounts = await createAccountsRepo(dbRef.current!).list();
  const txns = await createTransactionsRepo(dbRef.current!).list();
  return { accounts, txns };
}

beforeEach(async () => {
  setActivePinia(createPinia());
  dbRef.current = await createSqlJsDriver();
  await seed(dbRef.current);
});

describe('ledger store (B1)', () => {
  it('load() pulls accounts, categories, and last-5 recents', async () => {
    const store = useLedgerStore();
    await store.load();
    expect(store.accounts).toHaveLength(2);
    expect(store.categories).toHaveLength(3);
    expect(store.recent).toHaveLength(3);
    expect(store.loaded).toBe(true);
  });

  it('logs an expense and refreshes recents (2-click save path)', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.addTransaction({
      amount: 12050, kind: 'expense', account_id: 'acc-cash',
      to_account_id: null, category_id: 'cat-food', date: '2026-07-10', note: 'Lunch',
    });
    const all = await createTransactionsRepo(dbRef.current!).list();
    expect(all).toHaveLength(4);
    expect(store.recent[0]).toMatchObject({ amount: 12050, note: 'Lunch' });
  });

  it('invariant 2 still holds after logging (cash_flow ≡ Δtotal_balance)', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.addTransaction({
      amount: 30000, kind: 'expense', account_id: 'acc-bank',
      to_account_id: null, category_id: 'cat-food', date: '2026-07-11', note: null,
    });
    const { accounts, txns } = await snapshot();
    expect(cashFlow(accounts, txns, MONTH)).toBe(totalBalance(accounts, txns));
  });

  it('hub gauge reflects seed budgets: ₱13,500 spent of ₱15,000 caps = 0.9 (B2 accept)', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.budgets).toHaveLength(2);
    expect(store.hubGauge).toBe(0.9);
  });

  it('hub gauge clamps at 1 when spend exceeds caps', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    await store.addTransaction({
      amount: 300000, kind: 'expense', account_id: 'acc-bank',
      to_account_id: null, category_id: 'cat-food', date: '2026-07-13', note: null,
    });
    expect(store.hubGauge).toBe(1);
  });

  it('deleteTransaction removes the row and derived state refreshes (invariant 4)', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.hubGauge).toBe(0.9);
    await store.deleteTransaction('txn-expense-2');
    const all = await createTransactionsRepo(dbRef.current!).list();
    expect(all).toHaveLength(2);
    expect(store.recent.find((t) => t.id === 'txn-expense-2')).toBeUndefined();
    expect(store.hubGauge).toBe(0.6);
  });

  it('updateTransaction persists edits and re-buckets a backdated month (invariant 6)', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    const txn = store.transactions.find((t) => t.id === 'txn-expense-1')!;
    await store.updateTransaction({ ...txn, amount: 500000, date: '2026-06-15' });
    const saved = await createTransactionsRepo(dbRef.current!).getById('txn-expense-1');
    expect(saved).toMatchObject({ amount: 500000, date: '2026-06-15' });
    expect(store.hubGauge).toBe(0.3);
  });

  it('setMonth moves the visible month and reloads its caps', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.budgets).toHaveLength(2);
    await store.setMonth('2026-08');
    expect(store.month).toBe('2026-08');
    expect(store.budgets).toHaveLength(0);
    expect(store.hubGauge).toBeNull();
  });

  it('setCap upserts a cap for the visible month and 0 removes it', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    await store.setCap('cat-food', 1200000);
    expect(store.capsByCategory.get('cat-food')).toBe(1200000);
    await store.setCap('cat-salary', 100000);
    expect(store.capsByCategory.get('cat-salary')).toBe(100000);
    await store.setCap('cat-food', 0);
    expect(store.capsByCategory.has('cat-food')).toBe(false);
    expect(store.budgets.filter((b) => b.category_id === 'cat-food')).toHaveLength(0);
  });

  it('applySplit on the seed salary writes exact caps + one savings transfer', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    const buckets = parsePresetBuckets(store.presets[0]!.buckets)!;
    expect(buckets).toHaveLength(3);
    const income = await store.addTransaction({
      amount: 2000000, kind: 'income', account_id: 'acc-cash',
      to_account_id: null, category_id: 'cat-salary', date: '2026-07-15', note: 'Salary',
    });
    await store.setCap('cat-food', 111);
    await store.applySplit(income, buckets);

    expect(store.capsByCategory.get('cat-food')).toBe(1000000);
    expect(store.capsByCategory.get('cat-transport')).toBe(500000);
    const transfer = store.transactions.find((t) => t.kind === 'transfer' && t.amount === 200000);
    expect(transfer).toMatchObject({ account_id: 'acc-cash', to_account_id: 'acc-bank', date: '2026-07-15' });

    const { accounts, txns } = await snapshot();
    expect(sNet(accounts, txns, MONTH)).toBe(200000);
    expect(cashFlow(accounts, txns, MONTH)).toBe(totalBalance(accounts, txns));
  });

  it('applySplit skips self-transfers when income lands on the target account', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    const buckets = parsePresetBuckets(store.presets[0]!.buckets)!;
    const income = await store.addTransaction({
      amount: 2000000, kind: 'income', account_id: 'acc-bank',
      to_account_id: null, category_id: 'cat-salary', date: '2026-07-15', note: null,
    });
    await store.applySplit(income, buckets);
    expect(store.transactions.filter((t) => t.kind === 'transfer')).toHaveLength(0);
    expect(store.capsByCategory.get('cat-food')).toBe(1000000);
  });

  it('a "Saving" transfer counts in S_net, not in cash_flow', async () => {
    const store = useLedgerStore();
    await store.load();
    const before = cashFlow((await snapshot()).accounts, (await snapshot()).txns, MONTH);
    await store.addTransaction({
      amount: 200000, kind: 'transfer', account_id: 'acc-cash',
      to_account_id: 'acc-bank', category_id: null, date: '2026-07-12', note: null,
    });
    const { accounts, txns } = await snapshot();
    expect(sNet(accounts, txns, MONTH)).toBe(200000);
    expect(cashFlow(accounts, txns, MONTH)).toBe(before);
  });
});

describe('savings module (B5)', () => {
  function laptopGoal(over: Partial<Goal> = {}): Goal {
    return {
      id: 'goal-laptop', name: 'Laptop fund', target_amount: 3000000,
      deadline: null, account_id: 'acc-bank', saved_amount: 1130000, ...over,
    };
  }

  it('load() pulls goals', async () => {
    await createGoalsRepo(dbRef.current!).create(laptopGoal());
    const store = useLedgerStore();
    await store.load();
    expect(store.goals).toHaveLength(1);
    expect(store.goals[0]).toMatchObject({ id: 'goal-laptop', saved_amount: 1130000 });
  });

  it('addToGoal writes a regular→savings transfer, bumps saved_amount, keeps invariants 1 & 2', async () => {
    await createGoalsRepo(dbRef.current!).create(laptopGoal());
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();

    await store.addToGoal('goal-laptop', 'acc-cash', 500000);

    const goal = store.goals.find((g) => g.id === 'goal-laptop')!;
    expect(goal.saved_amount).toBe(1630000);
    const transfer = store.transactions.find(
      (t) => t.kind === 'transfer' && t.amount === 500000 && t.to_account_id === 'acc-bank',
    );
    expect(transfer).toMatchObject({ account_id: 'acc-cash', note: 'Goal: Laptop fund' });

    const { accounts, txns } = await snapshot();
    expect(sNet(accounts, txns, MONTH)).toBe(500000);
    expect(cashFlow(accounts, txns, MONTH)).toBe(totalBalance(accounts, txns));
  });

  it('addToGoal skips a self-transfer when the source is the linked account but still bumps progress', async () => {
    await createGoalsRepo(dbRef.current!).create(laptopGoal());
    const store = useLedgerStore();
    await store.load();
    const before = store.transactions.length;

    await store.addToGoal('goal-laptop', 'acc-bank', 200000);

    expect(store.transactions).toHaveLength(before);
    expect(store.goals.find((g) => g.id === 'goal-laptop')!.saved_amount).toBe(1330000);
  });

  it('saveGoal creates then updates, and deleteGoal removes', async () => {
    const store = useLedgerStore();
    await store.load();
    expect(store.goals).toHaveLength(0);

    await store.saveGoal(laptopGoal());
    expect(store.goals).toHaveLength(1);

    await store.saveGoal(laptopGoal({ target_amount: 4000000 }));
    expect(store.goals).toHaveLength(1);
    expect(store.goals[0]!.target_amount).toBe(4000000);

    await store.deleteGoal('goal-laptop');
    expect(store.goals).toHaveLength(0);
  });

  it('totalSavedAmount + savingsRateInfo wire domain/savings to the live current month', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.savingsRateInfo).toMatchObject({ pct: 0, capped: false, level: 'Bronze' });
    expect(store.totalSavedAmount).toBe(1100000);

    await store.addTransaction({
      amount: 300000, kind: 'transfer', account_id: 'acc-cash',
      to_account_id: 'acc-bank', category_id: null, date: '2026-07-18', note: null,
    });
    expect(store.savingsRateInfo).toMatchObject({ pct: 15, level: 'Gold' });
  });
});

describe('recurring engine + dues (B6)', () => {
  function tmplJson(
    o: Partial<RecurringTemplate> & Pick<RecurringTemplate, 'amount' | 'kind' | 'account_id'>,
  ): string {
    return JSON.stringify({
      to_account_id: null, category_id: null, note: null, total_payments: null, interval_months: null, ...o,
    });
  }
  async function addRecurring(p: Partial<Recurring> & Pick<Recurring, 'id' | 'template'>): Promise<void> {
    await createRecurringRepo(dbRef.current!).create({
      kind: 'subscription', frequency: 'monthly', next_due: '2026-07-15', auto_post: false, remaining_payments: null, ...p,
    });
  }

  it('load pulls recurring; dues computeds derive the card figures + next-month projection', async () => {
    await addRecurring({ id: 'rec-netflix', template: tmplJson({ amount: 54900, kind: 'expense', account_id: 'acc-bank', note: 'Netflix' }), next_due: '2026-07-15' });
    await addRecurring({ id: 'rec-loan', template: tmplJson({ amount: 230000, kind: 'expense', account_id: 'acc-bank', note: 'Gadget loan', total_payments: 24 }), kind: 'loan', next_due: '2026-07-30', remaining_payments: 10 });
    await addRecurring({ id: 'rec-google', template: tmplJson({ amount: 97900, kind: 'expense', account_id: 'acc-bank', note: 'Google One', interval_months: 12 }), kind: 'bill', frequency: 'custom', next_due: '2026-08-10' });

    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();

    expect(store.recurring).toHaveLength(3);
    expect(store.duesTotal).toBe(284900);
    expect(store.dueDates).toEqual(['2026-07-15', '2026-07-30']);
    const loanRow = store.duesRows.find((r) => r.id === 'rec-loan')!;
    expect(loanRow.loanTotal).toBe(24);
    expect(loanRow.loanRemaining).toBe(10);
    expect(store.duesNextMonth.total).toBe(382800);
    expect(store.duesNextMonth.reason).toBe('Google One lands in August');
  });

  it('runRecurring posts an auto_post due once, advances it, and skips asks-first + future dues', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    await addRecurring({ id: 'rec-auto', template: tmplJson({ amount: 200000, kind: 'transfer', account_id: 'acc-cash', to_account_id: 'acc-bank' }), kind: 'transfer', next_due: '2026-07-05', auto_post: true });
    await addRecurring({ id: 'rec-netflix', template: tmplJson({ amount: 54900, kind: 'expense', account_id: 'acc-bank', note: 'Netflix' }), next_due: '2026-07-15', auto_post: false });
    await addRecurring({ id: 'rec-future', template: tmplJson({ amount: 9900, kind: 'expense', account_id: 'acc-bank' }), next_due: '2026-09-01', auto_post: true });

    await store.runRecurring('2026-07-20');

    const txns = await createTransactionsRepo(dbRef.current!).list();
    const posted = txns.filter((t) => t.recurring_id === 'rec-auto');
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ amount: 200000, kind: 'transfer', to_account_id: 'acc-bank', date: '2026-07-05' });
    expect(store.recurring.find((r) => r.id === 'rec-auto')!.next_due).toBe('2026-08-05');
    expect(txns.some((t) => t.recurring_id === 'rec-netflix')).toBe(false);
    expect(txns.some((t) => t.recurring_id === 'rec-future')).toBe(false);
  });

  it('runRecurring catches up missed cycles and stops a loan at its term', async () => {
    const store = useLedgerStore();
    await store.load();
    await addRecurring({ id: 'rec-loan', template: tmplJson({ amount: 230000, kind: 'expense', account_id: 'acc-bank', note: 'Gadget loan', total_payments: 24 }), kind: 'loan', next_due: '2026-05-30', auto_post: true, remaining_payments: 2 });

    await store.runRecurring('2027-01-01');

    const posted = (await createTransactionsRepo(dbRef.current!).list()).filter((t) => t.recurring_id === 'rec-loan');
    expect(posted).toHaveLength(2);
    const loan = store.recurring.find((r) => r.id === 'rec-loan')!;
    expect(loan.remaining_payments).toBe(0);
    expect(loan.next_due).toBe('2026-07-30');
  });

  it('logDue posts an asks-first due exactly once (E += amount, no double-count) and marks it paid', async () => {
    await addRecurring({ id: 'rec-netflix', template: tmplJson({ amount: 54900, kind: 'expense', account_id: 'acc-bank', note: 'Netflix' }), next_due: '2026-07-15', auto_post: false });
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();

    const before = await snapshot();
    const eBefore = expenses(before.accounts, before.txns, MONTH);
    expect(store.duesRows.find((r) => r.id === 'rec-netflix')!.paid).toBe(false);
    expect(store.duesStillDue).toBe(54900);

    await store.logDue('rec-netflix');

    const after = await snapshot();
    const posted = after.txns.filter((t) => t.recurring_id === 'rec-netflix');
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ amount: 54900, kind: 'expense', date: '2026-07-15' });
    expect(expenses(after.accounts, after.txns, MONTH)).toBe(eBefore + 54900);
    expect(store.duesRows.find((r) => r.id === 'rec-netflix')!.paid).toBe(true);
    expect(store.duesStillDue).toBe(0);
    expect(store.recurring.find((r) => r.id === 'rec-netflix')!.next_due).toBe('2026-08-15');
  });
});

describe('statistics trends (B7)', () => {
  it('exposes a 6-month window with the live month flagged partial', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.statsMonths).toHaveLength(6);
    const now = store.statsMonths[5]!;
    expect(now).toBe(MONTH);
    const last = store.savingsTrend[5]!;
    expect(last.month).toBe(MONTH);
    expect(last.partial).toBe(true);
    expect(store.savingsTrend.slice(0, 5).every((p) => !p.partial)).toBe(true);
  });

  it('expense + savings series recompute after add/delete (invariant 4 — no stale stats)', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    const nowExpense = () => store.expenseTrend[5]!.value;
    const nowSaved = () => store.savingsTrend[5]!.value;

    expect(nowExpense()).toBe(1350000);
    const savedBefore = nowSaved();

    await store.addTransaction({
      amount: 25000, kind: 'expense', account_id: 'acc-cash',
      to_account_id: null, category_id: 'cat-food', date: '2026-07-22', note: null,
    });
    expect(nowExpense()).toBe(1375000);

    await store.deleteTransaction('txn-expense-2');
    expect(nowExpense()).toBe(925000);

    await store.addTransaction({
      amount: 300000, kind: 'transfer', account_id: 'acc-cash',
      to_account_id: 'acc-bank', category_id: null, date: '2026-07-23', note: null,
    });
    expect(nowSaved()).toBe(savedBefore + 300000);
  });

  it('wires the rate + spend-vs-budget cards from domain (§8.2 / §8.4)', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.spendVsBudget).toBeCloseTo(-10);
    expect(store.savingsRateDelta).toBeNull();

    expect(store.expenseTrendChange).toBeNull();
  });

  it('netTrend is free_cash_flow per month and recomputes on edit (invariant 4)', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.netTrend[5]!.value).toBe(650000);

    const income = store.transactions.find((t) => t.id === 'txn-income-1')!;
    await store.updateTransaction({ ...income, amount: 2500000 });
    expect(store.netTrend[5]!.value).toBe(1150000);
  });
});

describe('investments (B8)', () => {
  async function addInvestmentAccount(): Promise<void> {
    await createAccountsRepo(dbRef.current!).create({
      id: 'acc-mp2', name: 'MP2', type: 'investment', starting_balance: 1200000, essence_color: '#7A3FD0',
      archived: false, credit_limit: null, statement_day: null, due_day: null, points_rate: null,
    });
  }

  it('load pulls values; investmentsView computes §8.3 returns + period growth', async () => {
    await addInvestmentAccount();
    const iv = createInvestmentValuesRepo(dbRef.current!);
    await iv.create({ id: 'iv-06', account_id: 'acc-mp2', month: '2026-06', value: 1290000 });
    await iv.create({ id: 'iv-07', account_id: 'acc-mp2', month: '2026-07', value: 1320000 });

    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();

    expect(store.investmentValues).toHaveLength(2);
    const view = store.investmentsView.find((i) => i.account.id === 'acc-mp2')!;
    expect(view.marketValue).toBe(1320000);
    expect(view.returns).toBe(120000);
    expect(view.returnPct).toBeCloseTo(10);
    expect(view.periodGrowth).toBe(30000);
  });

  it('nets a deposit out of period growth — deposits ≠ gains (invariant 10)', async () => {
    await addInvestmentAccount();
    const iv = createInvestmentValuesRepo(dbRef.current!);
    await iv.create({ id: 'iv-06', account_id: 'acc-mp2', month: '2026-06', value: 1000000 });
    await iv.create({ id: 'iv-07', account_id: 'acc-mp2', month: '2026-07', value: 1520000 });

    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    await store.addTransaction({
      amount: 200000, kind: 'transfer', account_id: 'acc-cash',
      to_account_id: 'acc-mp2', category_id: null, date: '2026-07-06', note: null,
    });

    const view = store.investmentsView.find((i) => i.account.id === 'acc-mp2')!;
    expect(view.periodGrowth).toBe(320000);
    expect(view.returns).toBe(120000);
  });

  it('logInvestmentValue upserts one snapshot per account per month', async () => {
    await addInvestmentAccount();
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.investmentsView.find((i) => i.account.id === 'acc-mp2')!.marketValue).toBeNull();

    await store.logInvestmentValue('acc-mp2', 1300000, MONTH);
    expect(store.investmentValues).toHaveLength(1);
    expect(store.investmentsView.find((i) => i.account.id === 'acc-mp2')!.marketValue).toBe(1300000);

    await store.logInvestmentValue('acc-mp2', 1310000, MONTH);
    expect(store.investmentValues).toHaveLength(1);
    expect(store.investmentsView.find((i) => i.account.id === 'acc-mp2')!.marketValue).toBe(1310000);
  });
});

describe('credit card (B9)', () => {
  async function addCard(): Promise<void> {
    await createAccountsRepo(dbRef.current!).create({
      id: 'acc-rcbc', name: 'RCBC Flex', type: 'credit_card', starting_balance: 0, essence_color: '#B3282D',
      archived: false, credit_limit: 3000000, statement_day: 15, due_day: 5, points_rate: 2500,
    });
  }

  async function addCharges(): Promise<void> {
    const txns = createTransactionsRepo(dbRef.current!);
    const rows: Array<[string, number, string]> = [
      ['txn-card-jun-1', 489000, '2026-06-10'],
      ['txn-card-jun-2', 120000, '2026-06-24'],
      ['txn-card-jul-1', 420000, '2026-07-08'],
    ];
    for (const [id, amount, date] of rows) {
      await txns.create({
        id, amount, kind: 'expense', account_id: 'acc-rcbc', to_account_id: null,
        category_id: null, date, note: null,
        discount_rule_id: null, recurring_id: null, saved_item_id: null,
      });
    }
  }

  it('creditCardsView computes the §8.6 figures and flags a healthy card', async () => {
    await addCard();
    await addCharges();
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    await store.addTransaction({
      amount: 489000, kind: 'transfer', account_id: 'acc-cash',
      to_account_id: 'acc-rcbc', category_id: null, date: '2026-07-05', note: 'June statement',
    });

    const card = store.creditCardsView.find((c) => c.account.id === 'acc-rcbc')!;
    expect(card.owed).toBe(540000);
    expect(card.utilization).toBeCloseTo(18);
    expect(card.cardSpend).toBe(420000);
    expect(card.incomeShare).toBeCloseTo(21);
    expect(card.points).toBe(168);
    expect(card.previousStatement).toBe(489000);
    expect(card.paidInFull).toBe(true);
    expect(card.healthy).toBe(true);
    expect(store.cardHealthByAccount.get('acc-rcbc')!.owed).toBe(540000);
  });

  it('a card bill payment changes neither E nor cash_flow (invariant 8)', async () => {
    await addCard();
    await addCharges();
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();

    const before = await snapshot();
    const eBefore = expenses(before.accounts, before.txns, MONTH);
    const flowBefore = cashFlow(before.accounts, before.txns, MONTH);
    const owedBefore = store.creditCardsView.find((c) => c.account.id === 'acc-rcbc')!.owed;

    await store.addTransaction({
      amount: 489000, kind: 'transfer', account_id: 'acc-cash',
      to_account_id: 'acc-rcbc', category_id: null, date: '2026-07-05', note: 'June statement',
    });

    const after = await snapshot();
    expect(expenses(after.accounts, after.txns, MONTH)).toBe(eBefore);
    expect(cashFlow(after.accounts, after.txns, MONTH)).toBe(flowBefore);
    expect(store.creditCardsView.find((c) => c.account.id === 'acc-rcbc')!.owed).toBe(owedBefore - 489000);
  });

  it('flags an unpaid statement red and recomputes after the payment lands (invariant 4)', async () => {
    await addCard();
    await addCharges();
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();

    let card = store.creditCardsView.find((c) => c.account.id === 'acc-rcbc')!;
    expect(card.paidInFull).toBe(false);
    expect(card.checks.paidInFull).toBe('bad');
    expect(card.healthy).toBe(false);
    expect(card.estimatedInterest).toBe(Math.round(card.owed * 0.035));

    await store.addTransaction({
      amount: 489000, kind: 'transfer', account_id: 'acc-cash',
      to_account_id: 'acc-rcbc', category_id: null, date: '2026-07-05', note: 'June statement',
    });

    card = store.creditCardsView.find((c) => c.account.id === 'acc-rcbc')!;
    expect(card.paidInFull).toBe(true);
    expect(card.healthy).toBe(true);
    expect(card.estimatedInterest).toBeNull();
  });

  it('tracks billing-cycle partial/early payments, pending due_day state, overpaid 0% clamp, sheen_color, and reward_config', async () => {
    const mariConfig = serializeRewardConfig(findRewardPreset('maribank-credit')!.config);
    await createAccountsRepo(dbRef.current!).create({
      id: 'acc-mari',
      name: 'MariBank Credit',
      type: 'credit_card',
      starting_balance: 0,
      essence_color: '#0E7490',
      archived: false,
      credit_limit: 5000000,
      statement_day: 15,
      due_day: 5,
      points_rate: null,
      sheen_color: '#BAE6FD',
      reward_config: mariConfig,
    });

    const txns = createTransactionsRepo(dbRef.current!);
    await txns.create({
      id: 'txn-mari-jun',
      amount: 500000,
      kind: 'expense',
      account_id: 'acc-mari',
      to_account_id: null,
      category_id: 'cat-food',
      date: '2026-06-10',
      note: null,
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    });
    // Early payment right after June 15 cutoff + partial payment before July 5 due date
    await txns.create({
      id: 'txn-mari-pay-early',
      amount: 200000,
      kind: 'transfer',
      account_id: 'acc-cash',
      to_account_id: 'acc-mari',
      category_id: null,
      date: '2026-06-20',
      note: 'Early payment',
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    });
    await txns.create({
      id: 'txn-mari-pay-part',
      amount: 100000,
      kind: 'transfer',
      account_id: 'acc-cash',
      to_account_id: 'acc-mari',
      category_id: null,
      date: '2026-07-02',
      note: 'Partial payment',
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    });
    // July expenses: Food (eligible 1%) and Transport (excluded 0%)
    await txns.create({
      id: 'txn-mari-jul-food',
      amount: 300000,
      kind: 'expense',
      account_id: 'acc-mari',
      to_account_id: null,
      category_id: 'cat-food',
      date: '2026-07-03',
      note: null,
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    });
    await txns.create({
      id: 'txn-mari-jul-transport',
      amount: 200000,
      kind: 'expense',
      account_id: 'acc-mari',
      to_account_id: null,
      category_id: 'cat-transport',
      date: '2026-07-03',
      note: null,
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    });

    const store = useLedgerStore();
    store.month = MONTH;
    store.today = '2026-07-04';
    await store.load();

    let mari = store.creditCardsView.find((c) => c.account.id === 'acc-mari')!;
    expect(mari.account.sheen_color).toBe('#BAE6FD');
    expect(mari.previousStatement).toBe(500000);
    expect(mari.payments).toBe(300000);
    expect(mari.remainingStatement).toBe(200000);
    expect(mari.dueDate).toBe('2026-07-05');
    expect(mari.checks.paidInFull).toBe('pending');
    expect(mari.estimatedInterest).toBeNull();
    expect(hasFailingCheck(mari)).toBe(false);
    expect(mari.reward).toEqual({
      kind: 'cashback',
      earned: 3000, // 1% of ₱3,000 Food; Transport excluded
      unitLabel: 'cashback',
      rateSummary: '1% cashback',
      capped: false,
    });

    // Advancing past due_day transitions pending -> bad with interest estimate
    store.today = '2026-07-06';
    mari = store.creditCardsView.find((c) => c.account.id === 'acc-mari')!;
    expect(mari.checks.paidInFull).toBe('bad');
    expect(hasFailingCheck(mari)).toBe(true);
    expect(mari.estimatedInterest).toBe(Math.round(mari.owed * 0.035));

    // Overpaying the card leaves negative owed ("In credit") while clamping utilization to 0%
    await store.addTransaction({
      amount: 800000,
      kind: 'transfer',
      account_id: 'acc-cash',
      to_account_id: 'acc-mari',
      category_id: null,
      date: '2026-07-06',
      note: 'Overpayment',
    });
    mari = store.creditCardsView.find((c) => c.account.id === 'acc-mari')!;
    expect(mari.owed).toBe(-100000);
    expect(mari.utilization).toBe(0);
    expect(mari.paidInFull).toBe(true);
    expect(mari.healthy).toBe(true);
  });
});

describe('budget home calendar + graph wiring (E2)', () => {
  it('monthCells lay out the visible month and recompute after add/delete (invariant 4)', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();

    expect(store.monthCells).toHaveLength(35);
    const dayOf = (day: number) => store.monthCells.find((c) => c.day === day)!;
    expect(dayOf(5).spend).toBe(900000);
    expect(dayOf(6).spend).toBe(450000);
    expect(dayOf(12).spend).toBe(0);

    await store.addTransaction({
      amount: 25000, kind: 'expense', account_id: 'acc-cash',
      to_account_id: null, category_id: 'cat-food', date: '2026-07-12', note: null,
    });
    expect(store.monthCells.find((c) => c.day === 12)?.spend).toBe(25000);

    await store.deleteTransaction('txn-expense-2');
    expect(store.monthCells.find((c) => c.day === 6)?.spend).toBe(0);
  });

  it('dayCap spreads Σ cap over the month and is null without caps (§8.7)', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.dayCap).toBeCloseTo(1500000 / 31);

    await store.setMonth('2026-08');
    expect(store.dayCap).toBeNull();
    expect(store.monthCells.some((c) => c.level === 'over')).toBe(false);
  });

  it('weekDays is a 7-day window and weekChange guards a zero previous week', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.weekDays).toHaveLength(7);
    await store.setMonth('2026-06');
    expect(store.weekDays[6]?.date).toBe('2026-06-30');
    expect(store.weekTotal).toBe(0);
    expect(store.previousWeekTotal).toBe(0);
    expect(store.weekChange).toBeNull();
    expect(store.weekAverage).toBe(0);
  });
});

describe('reactive calendar day (month rollover)', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('re-derives the live month when the day advances, and carries the live view with it', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.liveMonth).toBe(MONTH);
    expect(store.statsMonths[5]).toBe(MONTH);

    store.today = '2026-08-01';
    await settle();

    expect(store.liveMonth).toBe('2026-08');
    expect(store.statsMonths[5]).toBe('2026-08');
    expect(store.savingsTrend[5]!.partial).toBe(true);
    expect(store.month).toBe('2026-08');
    expect(store.budgets).toHaveLength(0);
  });

  it('refreshToday() picks up a real clock advance (the App wake path)', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();
    expect(store.statsMonths[5]).toBe(MONTH);

    vi.setSystemTime(new Date('2026-08-01T09:00:00'));
    expect(store.statsMonths[5]).toBe(MONTH);

    store.refreshToday();
    await settle();

    expect(store.today).toBe('2026-08-01');
    expect(store.liveMonth).toBe('2026-08');
    expect(store.statsMonths[5]).toBe('2026-08');
  });

  it('leaves a deliberately-switched month alone across a rollover', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.setMonth('2026-05');

    store.today = '2026-08-01';
    await settle();

    expect(store.liveMonth).toBe('2026-08');
    expect(store.month).toBe('2026-05');
  });
});

describe('saved items (B10 · §7.6)', () => {
  it('load() pulls the library, ranked by use_count then recency', async () => {
    const store = useLedgerStore();
    await store.load();
    expect(store.savedItems.map((i) => i.id)).toEqual(['si-jeepney', 'si-sardines', 'si-pandesal']);
  });

  it('a log that used an item bumps use_count, remembers the price paid, moves recency', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.addTransaction({
      amount: 2800, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
      category_id: 'cat-food', date: '2026-07-14', note: 'Ligo Sardines',
      saved_item_id: 'si-sardines',
    });

    const item = await createSavedItemsRepo(dbRef.current!).getById('si-sardines');
    expect(item).toMatchObject({ use_count: 24, last_price: 2800, last_used_at: '2026-07-14' });
    expect(item!.usual_price).toBe(2600);
    expect(store.recent[0]!.saved_item_id).toBe('si-sardines');
    expect(store.savedItems.find((i) => i.id === 'si-sardines')!.use_count).toBe(24);
  });

  it('leaves the library alone for a log that used no item', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.addTransaction({
      amount: 2600, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
      category_id: 'cat-food', date: '2026-07-14', note: 'Ligo Sardines',
    });
    const item = await createSavedItemsRepo(dbRef.current!).getById('si-sardines');
    expect(item).toMatchObject({ use_count: 23, last_price: 2600, last_used_at: '2026-07-12' });
    expect(store.recent[0]!.saved_item_id).toBeNull();
  });

  it('does not re-bump when an existing log is edited (a correction is not a new use)', async () => {
    const store = useLedgerStore();
    await store.load();
    const txn = await store.addTransaction({
      amount: 2800, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
      category_id: 'cat-food', date: '2026-07-14', note: 'Ligo Sardines',
      saved_item_id: 'si-sardines',
    });
    await store.updateTransaction({ ...txn, amount: 3000 });

    const item = await createSavedItemsRepo(dbRef.current!).getById('si-sardines');
    expect(item!.use_count).toBe(24);
    expect(item!.last_price).toBe(2800);
    expect(store.recent[0]!.saved_item_id).toBe('si-sardines');
  });

  it('creates, edits and deletes a library item; an edit keeps its rank data', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.saveSavedItem({
      id: 'si-new', name: 'Kopiko 3-in-1', description: null, usual_price: 900,
      last_price: null, category_id: 'cat-food', kind: 'expense', use_count: 0, last_used_at: null,
    });
    expect(store.savedItems).toHaveLength(4);

    await store.addTransaction({
      amount: 900, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
      category_id: 'cat-food', date: '2026-07-14', note: 'Kopiko 3-in-1', saved_item_id: 'si-new',
    });
    const used = store.savedItems.find((i) => i.id === 'si-new')!;
    expect(used.use_count).toBe(1);

    await store.saveSavedItem({ ...used, name: 'Kopiko Brown' });
    const renamed = store.savedItems.find((i) => i.id === 'si-new')!;
    expect(renamed).toMatchObject({ name: 'Kopiko Brown', use_count: 1, last_price: 900 });

    await store.deleteSavedItem('si-new');
    expect(store.savedItems.map((i) => i.id)).not.toContain('si-new');
  });

  it('a log whose item has since been deleted still saves (the bump is a no-op)', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.deleteSavedItem('si-sardines');
    const txn = await store.addTransaction({
      amount: 2600, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
      category_id: 'cat-food', date: '2026-07-14', note: 'Ligo Sardines',
      saved_item_id: 'si-sardines',
    });
    expect(txn.id).toBeTruthy();
    expect((await createTransactionsRepo(dbRef.current!).list())).toHaveLength(4);
  });

  it('the library moves no money — E and cash_flow are untouched by a rename', async () => {
    const store = useLedgerStore();
    await store.load();
    const before = await snapshot();
    await store.saveSavedItem({
      ...store.savedItems.find((i) => i.id === 'si-sardines')!,
      name: 'Ligo Sardines (big)',
      usual_price: 9900,
    });
    const after = await snapshot();
    expect(expenses(after.accounts, after.txns, MONTH)).toBe(expenses(before.accounts, before.txns, MONTH));
    expect(cashFlow(after.accounts, after.txns, MONTH)).toBe(cashFlow(before.accounts, before.txns, MONTH));
  });
});

describe('discounts (B11 · §6.5 / §7.9)', () => {
  it('ships the bundled fare rules without a repo', async () => {
    const store = useLedgerStore();
    await store.load();
    expect(store.discountRulesVersion).toBe(1);
    expect(store.discountRules).toHaveLength(6);
    expect(store.discountLogs).toEqual([]);
    expect(store.discountSavedThisYear).toBe(0);
  });

  it('logs a discounted fare as an expense at the price actually paid', async () => {
    const store = useLedgerStore();
    await store.load();
    const before = await snapshot();

    const txn = await store.logDiscountedFare({
      ruleId: 'fare-jeepney-student',
      baseCentavos: 1500,
      discountedCentavos: 1200,
      accountId: 'acc-cash',
      categoryId: 'cat-transport',
      date: '2026-07-14',
      note: 'student fare',
    });

    expect(txn.amount).toBe(1200);
    expect(txn.kind).toBe('expense');
    expect(txn.discount_rule_id).toBe('fare-jeepney-student');

    const after = await snapshot();
    expect(expenses(after.accounts, after.txns, MONTH)).toBe(
      expenses(before.accounts, before.txns, MONTH) + 1200,
    );
    expect(cashFlow(after.accounts, after.txns, MONTH)).toBe(
      cashFlow(before.accounts, before.txns, MONTH) - 1200,
    );
  });

  it('records the base price so the yearly counter is exact, not reverse-engineered', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.logDiscountedFare({
      ruleId: 'fare-jeepney-student', baseCentavos: 1500, discountedCentavos: 1200,
      accountId: 'acc-cash', categoryId: 'cat-transport', date: '2026-07-14', note: null,
    });
    await store.logDiscountedFare({
      ruleId: 'fare-bus-train-senior', baseCentavos: 1300, discountedCentavos: 1050,
      accountId: 'acc-cash', categoryId: 'cat-transport', date: '2026-07-15', note: null,
    });

    const logs = await createDiscountLogsRepo(dbRef.current!).list();
    expect(logs.map((l) => l.base_amount).sort()).toEqual([1300, 1500]);
    expect(store.discountSavedThisYear).toBe(550);
  });

  it('counts only the current year', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.logDiscountedFare({
      ruleId: 'fare-jeepney-student', baseCentavos: 1500, discountedCentavos: 1200,
      accountId: 'acc-cash', categoryId: 'cat-transport', date: '2025-12-31', note: null,
    });
    expect(store.discountSavedThisYear).toBe(0);

    await store.logDiscountedFare({
      ruleId: 'fare-jeepney-student', baseCentavos: 1500, discountedCentavos: 1200,
      accountId: 'acc-cash', categoryId: 'cat-transport', date: '2026-01-02', note: null,
    });
    expect(store.discountSavedThisYear).toBe(300);
  });

  it('deleting the transaction drops it out of the counter (invariant 4)', async () => {
    const store = useLedgerStore();
    await store.load();
    const txn = await store.logDiscountedFare({
      ruleId: 'fare-jeepney-student', baseCentavos: 1500, discountedCentavos: 1200,
      accountId: 'acc-cash', categoryId: 'cat-transport', date: '2026-07-14', note: null,
    });
    expect(store.discountSavedThisYear).toBe(300);

    await store.deleteTransaction(txn.id);
    expect(store.discountSavedThisYear).toBe(0);
  });
});

describe('ledger store (B12 gamification)', () => {
  async function contribution(id: string, amount: number, date: string): Promise<void> {
    await createTransactionsRepo(dbRef.current!).create({
      id, amount, kind: 'transfer', account_id: 'acc-cash', to_account_id: 'acc-bank',
      category_id: null, date, note: null,
      discount_rule_id: null, recurring_id: null, saved_item_id: null,
    });
  }

  async function juneUnderBudget(): Promise<void> {
    await createBudgetsRepo(dbRef.current!).create({
      id: 'bud-food-jun', category_id: 'cat-food', month: '2026-06', cap_amount: 1000000,
    });
    await createTransactionsRepo(dbRef.current!).create({
      id: 'txn-jun-food', amount: 880000, kind: 'expense', account_id: 'acc-bank', to_account_id: null,
      category_id: 'cat-food', date: '2026-06-10', note: null,
      discount_rule_id: null, recurring_id: null, saved_item_id: null,
    });
  }

  it('counts a saving week per ISO week, not per log day', async () => {
    await contribution('c1', 100000, '2026-06-30');
    await contribution('c2', 50000, '2026-07-07');
    await contribution('c3', 50000, '2026-07-09');
    await contribution('c4', 50000, '2026-07-14');
    const store = useLedgerStore();
    await store.load();

    expect(store.savingStreak.weeks).toBe(3);
    expect(store.streakWeekBars.map((w) => w.week)).toEqual(['2026-W27', '2026-W28', '2026-W29']);
  });

  it('recomputes the streak when a transaction is deleted (invariant 4)', async () => {
    await contribution('c1', 100000, '2026-06-30');
    await contribution('c2', 50000, '2026-07-07');
    await contribution('c3', 50000, '2026-07-14');
    const store = useLedgerStore();
    await store.load();
    expect(store.savingStreak.weeks).toBe(3);

    await store.deleteTransaction('c2');
    expect(store.savingStreak.weeks).toBe(1);
  });

  it('offers last month’s leftover once the month has closed', async () => {
    await juneUnderBudget();
    const store = useLedgerStore();
    await store.load();
    expect(store.underBudgetSweep).toEqual({ month: '2026-06', leftover: 120000 });
  });

  it('sweeping moves the leftover into savings and counts the week double', async () => {
    await juneUnderBudget();
    await contribution('c1', 50000, '2026-07-07');
    const store = useLedgerStore();
    await store.load();
    expect(store.savingStreak.weeks).toBe(1);

    const before = await snapshot();
    await store.sweepUnderBudget('acc-cash', 'acc-bank');
    const after = await snapshot();

    expect(totalBalance(after.accounts, after.txns)).toBe(totalBalance(before.accounts, before.txns));
    expect(sNet(after.accounts, after.txns, MONTH)).toBe(sNet(before.accounts, before.txns, MONTH) + 120000);
    expect(store.savingStreak.weeks).toBe(3);
    expect(store.streakWeekBars[store.streakWeekBars.length - 1]).toMatchObject({ week: '2026-W29', swept: true });
  });

  it('offers a month only once', async () => {
    await juneUnderBudget();
    const store = useLedgerStore();
    await store.load();
    await store.sweepUnderBudget('acc-cash', 'acc-bank');

    expect(store.underBudgetSweep).toBeNull();
    expect(await createSweepsRepo(dbRef.current!).list()).toMatchObject([{ month: '2026-06' }]);

    const count = (await createTransactionsRepo(dbRef.current!).list()).length;
    await store.sweepUnderBudget('acc-cash', 'acc-bank');
    expect((await createTransactionsRepo(dbRef.current!).list()).length).toBe(count);
  });

  it('offers nothing when the closed month had no caps', async () => {
    const store = useLedgerStore();
    await store.load();
    expect(store.underBudgetSweep).toBeNull();
  });

  it('surfaces the next milestone with its ₱-to-go', async () => {
    const store = useLedgerStore();
    await store.load();
    expect(store.milestoneRows[0]).toMatchObject({ amount: 1000000, reached: true });
    expect(store.nextMilestone).toMatchObject({ amount: 5000000, toGo: 3900000 });
  });
});

describe('ledger store — concurrent load()', () => {
  async function overdueAutoTransfer(): Promise<void> {
    await createRecurringRepo(dbRef.current!).create({
      id: 'rec-auto', kind: 'transfer', frequency: 'monthly', next_due: '2026-07-01',
      auto_post: true, remaining_payments: null,
      template: JSON.stringify({
        amount: 200000, kind: 'transfer', account_id: 'acc-cash', to_account_id: 'acc-bank',
        category_id: null, note: 'Auto-save', total_payments: null, interval_months: null,
      }),
    });
  }

  it('posts a due auto-transfer exactly once when two components mount together', async () => {
    await overdueAutoTransfer();
    const store = useLedgerStore();
    await Promise.all([store.load(), store.load()]);

    const txns = await createTransactionsRepo(dbRef.current!).list();
    expect(txns.filter((t) => t.recurring_id === 'rec-auto')).toHaveLength(1);
  });

  it('keeps a loan schedule consistent under a double mount', async () => {
    await createRecurringRepo(dbRef.current!).create({
      id: 'rec-loan2', kind: 'loan', frequency: 'monthly', next_due: '2026-07-05',
      auto_post: true, remaining_payments: 10,
      template: JSON.stringify({
        amount: 230000, kind: 'expense', account_id: 'acc-bank', to_account_id: null,
        category_id: null, note: 'Gadget loan', total_payments: 24, interval_months: null,
      }),
    });
    const store = useLedgerStore();
    await Promise.all([store.load(), store.load(), store.load()]);

    const txns = await createTransactionsRepo(dbRef.current!).list();
    const paid = txns.filter((t) => t.recurring_id === 'rec-loan2');
    const row = await createRecurringRepo(dbRef.current!).getById('rec-loan2');
    expect(paid).toHaveLength(1);
    expect(row?.remaining_payments).toBe(9);
    expect(row?.next_due).toBe('2026-08-05');
  });

  it('still reloads on a later explicit call', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.load();
    expect(store.loaded).toBe(true);
    expect(store.accounts).toHaveLength(2);
  });
});

describe('accounts + essence colors (B13)', () => {
  it('saveAccount creates a new account with its essence pick and opening balance', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.saveAccount({
      id: 'acc-gcash', name: 'GCash', type: 'ewallet', starting_balance: 415000,
      essence_color: '#0D7A3F', archived: false,
      credit_limit: null, statement_day: null, due_day: null, points_rate: null,
    });

    const row = await createAccountsRepo(dbRef.current!).getById('acc-gcash');
    expect(row?.essence_color).toBe('#0D7A3F');
    expect(store.accounts).toHaveLength(3);
    expect(store.accountBalances.get('acc-gcash')).toBe(415000);
  });

  it('saveAccount updates an existing account instead of duplicating it', async () => {
    const store = useLedgerStore();
    await store.load();
    const cash = store.accounts.find((a) => a.id === 'acc-cash')!;
    await store.saveAccount({ ...cash, name: 'Wallet', essence_color: '#E8641B' });

    expect(store.accounts).toHaveLength(2);
    const row = await createAccountsRepo(dbRef.current!).getById('acc-cash');
    expect(row?.name).toBe('Wallet');
    expect(row?.essence_color).toBe('#E8641B');
  });

  it('saveAccount carries the credit-card fields through (§8.6 inputs)', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.saveAccount({
      id: 'acc-card', name: 'RCBC Flex', type: 'credit_card', starting_balance: 0,
      essence_color: '#B3282D', archived: false,
      credit_limit: 3000000, statement_day: 15, due_day: 5, points_rate: 2500,
    });

    const row = await createAccountsRepo(dbRef.current!).getById('acc-card');
    expect(row).toMatchObject({ credit_limit: 3000000, statement_day: 15, due_day: 5, points_rate: 2500 });
    expect(store.creditCardsView).toHaveLength(1);
  });

  it('accountGrowth carries one balance series per active savings account (D1)', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.saveAccount({
      id: 'acc-maya', name: 'Maya', type: 'ewallet', starting_balance: 100000,
      essence_color: '#E8641B', archived: false,
      credit_limit: null, statement_day: null, due_day: null, points_rate: null,
    });
    await store.addTransaction({
      amount: 200000, kind: 'transfer', account_id: 'acc-cash',
      to_account_id: 'acc-maya', category_id: null, date: '2026-06-20', note: null,
    });

    const series = store.accountGrowth;
    expect(series.map((s) => s.account.id)).toEqual(['acc-bank', 'acc-maya']);
    const maya = series.find((s) => s.account.id === 'acc-maya')!;
    expect(maya.points.map((p) => p.month)).toEqual(store.statsMonths);
    expect(maya.points[maya.points.length - 1]!.partial).toBe(true);
    const june = maya.points.find((p) => p.month === '2026-06')!;
    const may = maya.points.find((p) => p.month === '2026-05')!;
    expect(may.value).toBe(100000);
    expect(june.value).toBe(300000);
  });

  it('recomputes the growth lines when a transaction is deleted (invariant 4)', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.addTransaction({
      amount: 150000, kind: 'transfer', account_id: 'acc-cash',
      to_account_id: 'acc-bank', category_id: null, date: '2026-07-04', note: null,
    });
    const bankBefore = store.accountGrowth.find((s) => s.account.id === 'acc-bank')!.points;
    const liveBefore = bankBefore[bankBefore.length - 1]!.value;

    const added = store.transactions.find((t) => t.amount === 150000 && t.kind === 'transfer')!;
    await store.deleteTransaction(added.id);

    const bankAfter = store.accountGrowth.find((s) => s.account.id === 'acc-bank')!.points;
    const liveAfter = bankAfter[bankAfter.length - 1]!.value;
    expect(liveBefore - liveAfter).toBe(150000);
  });
});

describe('backup and CSV export (C3 · invariant 4)', () => {
  it('exports all tables and restores cleanly with derived stats recomputed', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.addTransaction({
      amount: 50000, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
      category_id: 'cat-food', date: '2026-07-12', note: 'Backup marker',
    });
    const savedRemaining = store.remainingBudget;
    const raw = await store.exportBackupJson('2026-07-21T08:00:00.000Z');
    const parsed = JSON.parse(raw);

    await store.addTransaction({
      amount: 100000, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
      category_id: 'cat-food', date: '2026-07-13', note: 'Post-backup spend',
    });
    expect(store.remainingBudget).toBe(savedRemaining - 100000);

    await store.restoreBackup(parsed);
    expect(store.remainingBudget).toBe(savedRemaining);
    expect(store.transactions.some((t) => t.note === 'Backup marker')).toBe(true);
    expect(store.transactions.some((t) => t.note === 'Post-backup spend')).toBe(false);

    const csv = await store.exportTransactionsCsv();
    expect(csv).toContain('Backup marker');
    expect(csv).toContain('500.00,50000');
  });
});

describe('restoreTransaction', () => {
  it('restores a deleted transaction and recomputes account balance and remainingBudget', async () => {
    const store = useLedgerStore();
    await store.load();
    const initialBudget = store.remainingBudget;
    const cashId = 'acc-cash';
    const initialCash = store.accountBalances.get(cashId) ?? 0;

    const created = await store.addTransaction({
      amount: 25000,
      kind: 'expense',
      account_id: cashId,
      to_account_id: null,
      category_id: 'cat-food',
      date: '2026-07-15',
      note: 'Undo check',
    });

    expect(store.remainingBudget).toBe(initialBudget - 25000);
    expect(store.accountBalances.get(cashId)).toBe(initialCash - 25000);

    await store.deleteTransaction(created.id);
    expect(store.transactions.some((t) => t.id === created.id)).toBe(false);
    expect(store.remainingBudget).toBe(initialBudget);
    expect(store.accountBalances.get(cashId)).toBe(initialCash);

    await store.restoreTransaction(created);
    expect(store.transactions.some((t) => t.id === created.id)).toBe(true);
    expect(store.remainingBudget).toBe(initialBudget - 25000);
    expect(store.accountBalances.get(cashId)).toBe(initialCash - 25000);
  });

  it('deletes a discounted-fare transaction cleanly under foreign-key constraints and restores its discount log on undo', async () => {
    const store = useLedgerStore();
    await store.load();
    const baselineSaved = store.discountSavedThisYear;
    const baselineLogCount = store.discountLogs.length;

    const fareTxn = await store.logDiscountedFare({
      ruleId: 'fare-jeepney-student',
      baseCentavos: 1500,
      discountedCentavos: 1200,
      accountId: 'acc-cash',
      categoryId: 'cat-transport',
      date: '2026-07-14',
      note: 'Jeepney fare',
    });

    expect(store.discountLogs).toHaveLength(baselineLogCount + 1);
    expect(store.discountSavedThisYear).toBe(baselineSaved + 300);

    await store.deleteTransaction(fareTxn.id);
    expect(store.transactions.some((t) => t.id === fareTxn.id)).toBe(false);
    expect(store.discountLogs).toHaveLength(baselineLogCount);
    expect(store.discountSavedThisYear).toBe(baselineSaved);
    expect(await createDiscountLogsRepo(dbRef.current!).getByTransactionId(fareTxn.id)).toBeNull();

    await store.restoreTransaction(fareTxn);
    expect(store.transactions.some((t) => t.id === fareTxn.id)).toBe(true);
    expect(store.discountLogs).toHaveLength(baselineLogCount + 1);
    expect(store.discountSavedThisYear).toBe(baselineSaved + 300);
    expect(await createDiscountLogsRepo(dbRef.current!).getByTransactionId(fareTxn.id)).toMatchObject({
      transaction_id: fareTxn.id,
      base_amount: 1500,
    });
  });
});

describe('M7 store regressions (BUG-004, BUG-018, BUG-020, BUG-021, BUG-022)', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('monthRecent filters transactions to the active month and caps at 5 (BUG-004)', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();

    await store.addTransaction({
      amount: 5000, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
      category_id: 'cat-food', date: '2026-08-02', note: 'August coffee',
    });
    for (let i = 1; i <= 4; i += 1) {
      await store.addTransaction({
        amount: 1000 * i, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
        category_id: 'cat-food', date: `2026-07-1${i}`, note: `July-${i}`,
      });
    }

    expect(store.recent.some((t) => t.date === '2026-08-02')).toBe(true);
    expect(store.monthRecent).toHaveLength(5);
    expect(store.monthRecent.every((t) => t.date.startsWith('2026-07'))).toBe(true);

    await store.setMonth('2026-08');
    expect(store.monthRecent).toHaveLength(1);
    expect(store.monthRecent[0]!.note).toBe('August coffee');
  });

  it('orders same-date transactions deterministically by rowid DESC (BUG-020)', async () => {
    const store = useLedgerStore();
    await store.load();

    const first = await store.addTransaction({
      amount: 1100, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
      category_id: 'cat-food', date: '2026-07-14', note: 'First logged',
    });
    const second = await store.addTransaction({
      amount: 2200, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
      category_id: 'cat-food', date: '2026-07-14', note: 'Second logged',
    });

    const repo = createTransactionsRepo(dbRef.current!);
    const listed = (await repo.list()).filter((t) => t.date === '2026-07-14');
    expect(listed.map((t) => t.id)).toEqual([second.id, first.id]);
    const byAcc = (await repo.listByAccount('acc-cash')).filter((t) => t.date === '2026-07-14');
    expect(byAcc.map((t) => t.id)).toEqual([second.id, first.id]);
    expect(store.monthRecent[0]!.id).toBe(second.id);
  });

  it('deleteTransaction removes the matching sweep row and refreshes sweptMonths (BUG-021)', async () => {
    await createBudgetsRepo(dbRef.current!).create({
      id: 'bud-food-jun', category_id: 'cat-food', month: '2026-06', cap_amount: 1000000,
    });
    await createTransactionsRepo(dbRef.current!).create({
      id: 'txn-jun-food', amount: 880000, kind: 'expense', account_id: 'acc-bank', to_account_id: null,
      category_id: 'cat-food', date: '2026-06-10', note: null,
      discount_rule_id: null, recurring_id: null, saved_item_id: null,
    });
    const store = useLedgerStore();
    await store.load();
    expect(store.underBudgetSweep).toEqual({ month: '2026-06', leftover: 120000 });

    await store.sweepUnderBudget('acc-cash', 'acc-bank');
    expect(store.sweeps).toHaveLength(1);
    expect(store.underBudgetSweep).toBeNull();

    const sweepTxnId = store.sweeps[0]!.transaction_id;
    await store.deleteTransaction(sweepTxnId);

    expect(store.sweeps).toHaveLength(0);
    expect(await createSweepsRepo(dbRef.current!).list()).toHaveLength(0);
    expect(store.underBudgetSweep).toEqual({ month: '2026-06', leftover: 120000 });
  });

  it('refreshes liveMonthBudgets and lastMonthBudgets on setCap and month rollover (BUG-018, BUG-022)', async () => {
    await createTransactionsRepo(dbRef.current!).create({
      id: 'txn-jun-food', amount: 880000, kind: 'expense', account_id: 'acc-bank', to_account_id: null,
      category_id: 'cat-food', date: '2026-06-10', note: null,
      discount_rule_id: null, recurring_id: null, saved_item_id: null,
    });
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();

    await store.setMonth('2026-05');
    expect(store.spendVsBudget).toBeCloseTo(-10);
    await store.setCap('cat-food', 2000000, MONTH);
    expect(store.liveMonthBudgets.find((b) => b.category_id === 'cat-food')?.cap_amount).toBe(2000000);
    expect(store.spendVsBudget).toBeCloseTo(-46);

    expect(store.underBudgetSweep).toBeNull();
    await store.setCap('cat-food', 1000000, '2026-06');
    expect(store.underBudgetSweep).toEqual({ month: '2026-06', leftover: 120000 });

    await store.setCap('cat-food', 1000000, MONTH);
    store.today = '2026-08-01';
    await settle();
    expect(store.liveMonth).toBe('2026-08');
    expect(store.liveMonthBudgets).toHaveLength(0);
    expect(store.spendVsBudget).toBeNull();
    expect(store.underBudgetSweep).toEqual({ month: '2026-07', leftover: 150000 });
  });

  it('rolls back all tables atomically when restoreBackup fails mid-write (BUG-021)', async () => {
    const store = useLedgerStore();
    await store.load();
    await store.addTransaction({
      amount: 4200, kind: 'expense', account_id: 'acc-cash', to_account_id: null,
      category_id: 'cat-food', date: '2026-07-14', note: 'Before failed restore',
    });

    const raw = await store.exportBackupJson('2026-07-21T08:00:00.000Z');
    const broken = JSON.parse(raw);
    broken.tables.transactions.push({ ...broken.tables.transactions[0] });

    await expect(store.restoreBackup(broken)).rejects.toThrow();

    const accounts = await createAccountsRepo(dbRef.current!).list();
    const txns = await createTransactionsRepo(dbRef.current!).list();
    expect(accounts).toHaveLength(2);
    expect(txns.some((t) => t.note === 'Before failed restore')).toBe(true);
  });
});

describe('Phase 1 Batch 2 store guards (BUG-06, BUG-07)', () => {
  it('saveAccount rejects normalized duplicate active account names on create & update', async () => {
    const store = useLedgerStore();
    await store.load();

    await expect(
      store.saveAccount({
        id: 'acc-dup',
        name: '  bpi ',
        type: 'bank',
        starting_balance: 0,
        essence_color: '#0D7A3F',
        archived: false,
        credit_limit: null,
        statement_day: null,
        due_day: null,
        points_rate: null,
      }),
    ).rejects.toThrow(DUPLICATE_ACCOUNT_ERROR);

    const cash = store.accounts.find((a) => a.id === 'acc-cash')!;
    await expect(store.saveAccount({ ...cash, name: '  BPI  ' })).rejects.toThrow(DUPLICATE_ACCOUNT_ERROR);

    await expect(store.saveAccount({ ...cash, name: '  cash ' })).resolves.toBeUndefined();
  });

  it('archiveAccount soft-deletes and guards against archiving the last active account (also in saveAccount)', async () => {
    const store = useLedgerStore();
    await store.load();
    expect(store.accounts.filter((a) => !a.archived)).toHaveLength(2);

    await store.archiveAccount('acc-cash');
    expect(store.accounts.find((a) => a.id === 'acc-cash')?.archived).toBe(true);
    expect(store.accounts.filter((a) => !a.archived)).toHaveLength(1);
    expect(store.transactions.some((t) => t.account_id === 'acc-cash')).toBe(true);

    await expect(store.archiveAccount('acc-cash')).resolves.toBeUndefined();

    await expect(store.archiveAccount('acc-bank')).rejects.toThrow('Cannot archive the last active account.');
    const bank = store.accounts.find((a) => a.id === 'acc-bank')!;
    await expect(store.saveAccount({ ...bank, archived: true })).rejects.toThrow('Cannot archive the last active account.');
    expect(store.accounts.find((a) => a.id === 'acc-bank')?.archived).toBe(false);

    await expect(
      store.saveAccount({
        id: 'acc-cash-2',
        name: 'cash',
        type: 'cash',
        starting_balance: 5000,
        essence_color: '#1E3A6E',
        archived: false,
        credit_limit: null,
        statement_day: null,
        due_day: null,
        points_rate: null,
      }),
    ).resolves.toBeUndefined();
  });

  it('skips archived account templates in runRecurring, logDue, and autoTransferByAccount', async () => {
    await createAccountsRepo(dbRef.current!).create({
      id: 'acc-archived',
      name: 'Archived Wallet',
      type: 'ewallet',
      starting_balance: 0,
      essence_color: '#1E3A6E',
      archived: true,
      credit_limit: null,
      statement_day: null,
      due_day: null,
      points_rate: null,
    });

    const recRepo = createRecurringRepo(dbRef.current!);
    await recRepo.create({
      id: 'rec-arch-auto',
      kind: 'subscription',
      frequency: 'monthly',
      next_due: '2026-07-05',
      auto_post: true,
      remaining_payments: null,
      template: JSON.stringify({
        amount: 50000, kind: 'expense', account_id: 'acc-archived', to_account_id: null,
        category_id: 'cat-food', note: 'Archived Auto', total_payments: null, interval_months: null,
      }),
    });
    await recRepo.create({
      id: 'rec-arch-manual',
      kind: 'bill',
      frequency: 'monthly',
      next_due: '2026-07-10',
      auto_post: false,
      remaining_payments: null,
      template: JSON.stringify({
        amount: 75000, kind: 'expense', account_id: 'acc-cash', to_account_id: 'acc-archived',
        category_id: null, note: 'Archived Manual', total_payments: null, interval_months: null,
      }),
    });
    await recRepo.create({
      id: 'rec-arch-transfer',
      kind: 'transfer',
      frequency: 'monthly',
      next_due: '2026-07-12',
      auto_post: true,
      remaining_payments: null,
      template: JSON.stringify({
        amount: 100000, kind: 'transfer', account_id: 'acc-cash', to_account_id: 'acc-archived',
        category_id: null, note: 'Archived Transfer', total_payments: null, interval_months: null,
      }),
    });

    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();

    expect(store.autoTransferByAccount.has('acc-archived')).toBe(false);
    expect(store.duesRows.some((r) => r.id === 'rec-arch-auto' || r.id === 'rec-arch-manual')).toBe(false);

    await store.runRecurring('2026-07-20');
    await store.logDue('rec-arch-manual');

    const txns = await createTransactionsRepo(dbRef.current!).list();
    expect(txns.filter((t) => t.recurring_id !== null)).toHaveLength(0);
    expect((await recRepo.getById('rec-arch-auto'))?.next_due).toBe('2026-07-05');
    expect((await recRepo.getById('rec-arch-manual'))?.next_due).toBe('2026-07-10');
  });

  it('restoreBackup succeeds when a legacy backup contains duplicate active account names', async () => {
    const store = useLedgerStore();
    await store.load();
    const payload = JSON.parse(await store.exportBackupJson('2026-07-21T08:00:00.000Z'));
    payload.tables.accounts.push({
      id: 'acc-legacy-dup',
      name: '  cash  ',
      type: 'cash',
      starting_balance: 25000,
      essence_color: '#1E3A6E',
      archived: false,
      credit_limit: null,
      statement_day: null,
      due_day: null,
      points_rate: null,
    });

    await expect(store.restoreBackup(payload)).resolves.toBeUndefined();
    expect(store.accounts).toHaveLength(3);
    expect(store.accounts.some((a) => a.id === 'acc-legacy-dup' && !a.archived)).toBe(true);
  });

  it('saveAccountsBatch atomically upserts/archives wallets and rejects invalid batches without partial writes', async () => {
    const store = useLedgerStore();
    await store.load();

    await store.saveAccountsBatch(
      [
        {
          id: 'acc-gcash',
          name: 'GCash',
          type: 'ewallet',
          starting_balance: 50000,
          essence_color: '#1E3A6E',
          archived: false,
          credit_limit: null,
          statement_day: null,
          due_day: null,
          points_rate: null,
        },
        {
          id: 'acc-maya',
          name: 'Maya',
          type: 'ewallet',
          starting_balance: 25000,
          essence_color: '#0D7A3F',
          archived: false,
          credit_limit: null,
          statement_day: null,
          due_day: null,
          points_rate: null,
        },
      ],
      ['acc-cash'],
    );

    expect(store.accounts.find((a) => a.id === 'acc-cash')?.archived).toBe(true);
    expect(store.accounts.some((a) => a.id === 'acc-gcash' && !a.archived)).toBe(true);
    expect(store.accounts.some((a) => a.id === 'acc-maya' && !a.archived)).toBe(true);

    await expect(
      store.saveAccountsBatch([
        {
          id: 'acc-dup-batch',
          name: '  gcash ',
          type: 'ewallet',
          starting_balance: 0,
          essence_color: '#1E3A6E',
          archived: false,
          credit_limit: null,
          statement_day: null,
          due_day: null,
          points_rate: null,
        },
      ]),
    ).rejects.toThrow(DUPLICATE_ACCOUNT_ERROR);
    expect(await createAccountsRepo(dbRef.current!).getById('acc-dup-batch')).toBeNull();
  });

  it('setCapsBatch atomically creates, updates, and removes caps in one transaction and deduplicates legacy backup caps', async () => {
    const store = useLedgerStore();
    store.month = MONTH;
    await store.load();

    // seed() has bud-food (1000000), bud-transport (500000), and cat-salary (uncapped)
    await store.setCapsBatch([
      { categoryId: 'cat-food', capCentavos: 0 },
      { categoryId: 'cat-transport', capCentavos: 700000 },
      { categoryId: 'cat-salary', capCentavos: 200000 },
    ]);

    expect(store.capsByCategory.has('cat-food')).toBe(false);
    expect(store.capsByCategory.get('cat-transport')).toBe(700000);
    expect(store.capsByCategory.get('cat-salary')).toBe(200000);

    const payload = JSON.parse(await store.exportBackupJson('2026-07-21T08:00:00.000Z'));
    payload.tables.budgets.push({
      id: 'bud-legacy-dup',
      category_id: 'cat-transport',
      month: MONTH,
      cap_amount: 850000,
    });
    await expect(store.restoreBackup(payload)).resolves.toBeUndefined();
    expect(store.capsByCategory.get('cat-transport')).toBe(850000);
  });
});
