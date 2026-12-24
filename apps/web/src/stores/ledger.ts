import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { getDb } from '../db';
import { runInTransaction, type SqlDriver } from '../db/driver';
import { createAccountsRepo } from '../db/repositories/accountsRepo';
import { createBudgetsRepo } from '../db/repositories/budgetsRepo';
import { createCategoriesRepo } from '../db/repositories/categoriesRepo';
import { createDiscountLogsRepo } from '../db/repositories/discountLogsRepo';
import { createGoalsRepo } from '../db/repositories/goalsRepo';
import { createInvestmentValuesRepo } from '../db/repositories/investmentValuesRepo';
import { createRecurringRepo } from '../db/repositories/recurringRepo';
import { createSavedItemsRepo } from '../db/repositories/savedItemsRepo';
import { createSplitPresetsRepo } from '../db/repositories/splitPresetsRepo';
import { createSweepsRepo } from '../db/repositories/sweepsRepo';
import { createTransactionsRepo } from '../db/repositories/transactionsRepo';
import { budgetDonutSummary, spentByCategory, totalCap, vsBudget } from '../domain/budgets';
import {
  accountGrowthSeries, expenseSeries, monthKeys, netSeries, savingsComparison, savingsSeries,
} from '../domain/statistics';
import type { SeriesPoint } from '../domain/statistics';
import {
  dueNextMonth, dueThisMonth, duesTotal as sumDueRows, nextDueAfter, parseRecurringTemplate,
  stillDue as sumUnpaid,
} from '../domain/dues';
import {
  addDays, averagePerDay, dailyCapAverage, daysInMonth, lastSevenDays, monthGrid, spendByDay,
  spendByDayInRange, sumSpend,
} from '../domain/calendar';
import { formatMonthDay, monthOf, shiftMonth } from '../domain/dates';
import { avgContribution, projectedGoalMonth, savingsRate } from '../domain/savings';
import { investmentSummary } from '../domain/investments';
import { cardHealth } from '../domain/credit';
import { touchSavedItem } from '../domain/savedItems';
import { discountSaved } from '../domain/discounts';
import {
  buildBackupPayload,
  transactionsToCsv,
  type BackupPayload,
  type LedgerSnapshot,
} from '../domain/backup';
import {
  milestones, streak, streakBars, sweepOffer as offerSweep, sweptWeekKeys, visibleMilestones,
} from '../domain/gamification';
import type { DiscountRule, DiscountRuleSet } from '../domain/discounts';
import discountRulesFile from '../data/discountRules.json';
import { allocateSplit, daysLeftInMonth } from '../domain/split';
import {
  allAccountBalances, income, isSavingsAccount, momChange, sNet,
} from '../domain/stats';
import { localTodayISO } from '../utils/dateFormat';
import type {
  Account, Budget, Category, DiscountLog, Goal, InvestmentValue, Recurring, SavedItem,
  SplitPreset, Sweep, Transaction,
} from '../db/repositories/types';
import type { RecurringTemplate } from '../domain/dues';
import type { SplitBucket } from '../domain/split';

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

function loanExhausted(r: Recurring): boolean {
  return r.kind === 'loan' && r.remaining_payments !== null && r.remaining_payments <= 0;
}

function advanceRecurring(r: Recurring, tmpl: RecurringTemplate): Recurring {
  return {
    ...r,
    next_due: nextDueAfter(r.next_due, r.frequency, tmpl.interval_months),
    remaining_payments:
      r.kind === 'loan' && r.remaining_payments !== null
        ? Math.max(0, r.remaining_payments - 1)
        : r.remaining_payments,
  };
}

function hasMissingOrArchivedAccount(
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

const RECENTS_LIMIT = 5;
const STATS_WINDOW = 6;

function completedChange(points: SeriesPoint[]): number | null {
  const done = points.filter((p) => !p.partial).map((p) => p.value);
  if (done.length < 2) return null;
  return momChange(done[done.length - 1]!, done[done.length - 2]!);
}

export const useLedgerStore = defineStore('ledger', () => {
  const accounts = ref<Account[]>([]);
  const categories = ref<Category[]>([]);
  const transactions = ref<Transaction[]>([]);
  const presets = ref<SplitPreset[]>([]);
  const goals = ref<Goal[]>([]);
  const recurring = ref<Recurring[]>([]);
  const investmentValues = ref<InvestmentValue[]>([]);
  const savedItems = ref<SavedItem[]>([]);
  const discountLogs = ref<DiscountLog[]>([]);
  const sweeps = ref<Sweep[]>([]);
  const allBudgets = ref<Budget[]>([]);
  const discountRules: DiscountRule[] = (discountRulesFile as DiscountRuleSet).rules;
  const discountRulesVersion = (discountRulesFile as DiscountRuleSet).version;
  const today = ref(localTodayISO());
  const liveMonth = computed(() => monthOf(today.value));
  const month = ref(liveMonth.value);
  const loaded = ref(false);

  const budgets = computed(() => allBudgets.value.filter((b) => b.month === month.value));
  const liveMonthBudgets = computed(() => allBudgets.value.filter((b) => b.month === liveMonth.value));
  const lastMonthBudgets = computed(() => {
    const prev = shiftMonth(liveMonth.value, -1);
    return allBudgets.value.filter((b) => b.month === prev);
  });

  watch(liveMonth, (now, was) => {
    if (month.value === was) month.value = now;
  });

  function refreshToday(): void {
    today.value = localTodayISO();
  }

  const recent = computed(() => transactions.value.slice(0, RECENTS_LIMIT));
  const monthRecent = computed(() =>
    transactions.value.filter((t) => monthOf(t.date) === month.value).slice(0, RECENTS_LIMIT),
  );

  const accountBalances = computed(() => allAccountBalances(accounts.value, transactions.value));
  const spendSlices = computed(() => spentByCategory(accounts.value, transactions.value, month.value));
  const spentByCategoryMap = computed(
    () => new Map(spendSlices.value.map((s) => [s.category_id, s.amount])),
  );
  const capTotal = computed(() => totalCap(budgets.value, month.value));
  const budgetDonut = computed(() =>
    budgetDonutSummary(spendSlices.value, budgets.value, capTotal.value, month.value),
  );
  const hubGauge = computed(() =>
    capTotal.value === 0 ? null : Math.min(budgetDonut.value.cappedSpent / capTotal.value, 1),
  );
  const remainingBudget = computed(() => capTotal.value - budgetDonut.value.cappedSpent);
  const capsByCategory = computed(
    () => new Map(budgets.value.map((b) => [b.category_id, b.cap_amount])),
  );
  const spentByCappedCategory = computed(
    () =>
      new Map(
        [...capsByCategory.value.keys()].map((id) => [id, spentByCategoryMap.value.get(id) ?? 0]),
      ),
  );
  const usedByCategory = computed(
    () =>
      new Map(
        [...capsByCategory.value.entries()].map(([id, cap]) => [
          id,
          cap === 0 ? null : ((spentByCategoryMap.value.get(id) ?? 0) / cap) * 100,
        ]),
      ),
  );
  const daysLeft = computed(() => daysLeftInMonth(today.value, month.value));
  const safeSpendToday = computed(() =>
    month.value === liveMonth.value && daysLeft.value > 0
      ? remainingBudget.value / daysLeft.value
      : null,
  );

  const daySpends = computed(() => spendByDay(accounts.value, transactions.value, month.value));
  const dayCap = computed(() => dailyCapAverage(capTotal.value, month.value));
  const monthCells = computed(() => monthGrid(month.value, today.value, daySpends.value, dayCap.value));

  const weekEnd = computed(() =>
    month.value === liveMonth.value
      ? today.value
      : formatMonthDay(month.value, daysInMonth(month.value)),
  );
  const twoWeekSpends = computed(() =>
    spendByDayInRange(accounts.value, transactions.value, addDays(weekEnd.value, -13), weekEnd.value),
  );
  const weekDays = computed(() => lastSevenDays(twoWeekSpends.value, weekEnd.value));
  const previousWeekDays = computed(() => lastSevenDays(twoWeekSpends.value, addDays(weekEnd.value, -7)));
  const weekTotal = computed(() => sumSpend(weekDays.value));
  const previousWeekTotal = computed(() => sumSpend(previousWeekDays.value));
  const weekChange = computed(() => momChange(weekTotal.value, previousWeekTotal.value));
  const weekAverage = computed(() => averagePerDay(weekDays.value));

  const savingsAccountsView = computed(() =>
    accounts.value
      .filter((a) => !a.archived && isSavingsAccount(a))
      .map((a) => ({ account: a, balance: accountBalances.value.get(a.id) ?? 0 })),
  );
  const totalSavedAmount = computed(() =>
    savingsAccountsView.value.reduce((sum, row) => sum + row.balance, 0),
  );
  const savingsRateInfo = computed(() =>
    savingsRate(
      sNet(accounts.value, transactions.value, liveMonth.value),
      income(accounts.value, transactions.value, liveMonth.value),
    ),
  );
  const goalAvgContribution = computed(() =>
    avgContribution(accounts.value, transactions.value, liveMonth.value),
  );
  const goalProjections = computed(
    () =>
      new Map(
        goals.value.map((g) => [g.id, projectedGoalMonth(g, goalAvgContribution.value, today.value)]),
      ),
  );

  const sweptWeeks = computed(() => sweptWeekKeys(sweeps.value, transactions.value));
  const sweptMonths = computed(() => {
    if (sweeps.value.length === 0) return new Set<string>();
    const txnIds = new Set(transactions.value.map((t) => t.id));
    return new Set(sweeps.value.filter((s) => txnIds.has(s.transaction_id)).map((s) => s.month));
  });
  const savingStreak = computed(() =>
    streak(accounts.value, transactions.value, today.value, sweptWeeks.value),
  );
  const streakWeekBars = computed(() => streakBars(savingStreak.value));
  const milestoneRows = computed(() =>
    visibleMilestones(milestones(accounts.value, transactions.value, liveMonth.value)),
  );
  const nextMilestone = computed(() => milestoneRows.value.find((r) => r.next) ?? null);
  const underBudgetSweep = computed(() =>
    offerSweep(accounts.value, transactions.value, lastMonthBudgets.value, today.value, sweptMonths.value),
  );

  const investmentsView = computed(() => {
    const snapsByAccount = new Map<string, InvestmentValue[]>();
    for (const v of investmentValues.value) {
      let list = snapsByAccount.get(v.account_id);
      if (!list) {
        list = [];
        snapsByAccount.set(v.account_id, list);
      }
      list.push(v);
    }

    return accounts.value
      .filter((a) => !a.archived && a.type === 'investment')
      .map((a) => {
        const snaps = snapsByAccount.get(a.id) ?? [];
        const latest = snaps.reduce<InvestmentValue | null>(
          (best, v) => (best === null || v.month > best.month ? v : best),
          null,
        );
        const marketValue = latest?.value ?? null;
        const prev = latest ? snaps.find((v) => v.month === shiftMonth(latest.month, -1)) ?? null : null;
        const metrics = investmentSummary(
          a,
          transactions.value,
          marketValue,
          prev?.value ?? null,
          latest?.month ?? null,
        );
        return {
          account: a,
          balance: accountBalances.value.get(a.id) ?? 0,
          marketValue,
          valueMonth: latest?.month ?? null,
          returns: metrics.returns,
          returnPct: metrics.returnPct,
          periodGrowth: metrics.periodGrowth,
        };
      });
  });

  const creditCardsView = computed(() => {
    const cards = accounts.value.filter((a) => !a.archived && a.type === 'credit_card');
    if (cards.length === 0) return [];
    const mIncome = income(accounts.value, transactions.value, month.value);
    return cards.map((a) => cardHealth(a, accounts.value, transactions.value, month.value, mIncome));
  });
  const cardHealthByAccount = computed(() => new Map(creditCardsView.value.map((c) => [c.account.id, c])));

  const duesRows = computed(() => dueThisMonth(recurring.value, transactions.value, month.value, accounts.value));
  const duesTotal = computed(() => sumDueRows(duesRows.value));
  const duesStillDue = computed(() => sumUnpaid(duesRows.value));
  const duesNextMonth = computed(() => dueNextMonth(recurring.value, month.value, accounts.value));
  const dueDates = computed(() =>
    duesRows.value.map((r) => formatMonthDay(month.value, r.dueDay)),
  );
  const autoTransferByAccount = computed(() => {
    const byId = new Map(accounts.value.map((a) => [a.id, a]));
    const map = new Map<string, { amount: number; dueDay: number }>();
    for (const r of recurring.value) {
      if (r.kind !== 'transfer' || !r.auto_post) continue;
      const tmpl = parseRecurringTemplate(r.template);
      if (tmpl === null || tmpl.to_account_id === null) continue;
      if (hasMissingOrArchivedAccount(tmpl, byId)) continue;
      map.set(tmpl.to_account_id, { amount: tmpl.amount, dueDay: Number(r.next_due.slice(8, 10)) });
    }
    return map;
  });

  const statsMonths = computed(() => monthKeys(liveMonth.value, STATS_WINDOW));
  const savingsTrend = computed(() =>
    savingsSeries(accounts.value, transactions.value, statsMonths.value, liveMonth.value),
  );
  const savingsTrendComparison = computed(() =>
    savingsComparison(
      accounts.value,
      transactions.value,
      statsMonths.value,
      liveMonth.value,
      savingsTrend.value,
    ),
  );
  const expenseTrend = computed(() =>
    expenseSeries(accounts.value, transactions.value, statsMonths.value, liveMonth.value),
  );
  const netTrend = computed(() =>
    netSeries(accounts.value, transactions.value, statsMonths.value, liveMonth.value),
  );
  const savingsTrendChange = computed(() => completedChange(savingsTrend.value));
  const expenseTrendChange = computed(() => completedChange(expenseTrend.value));
  const netTrendChange = computed(() => completedChange(netTrend.value));

  const savingsRatePrev = computed(() => {
    const prev = shiftMonth(liveMonth.value, -1);
    return savingsRate(
      sNet(accounts.value, transactions.value, prev),
      income(accounts.value, transactions.value, prev),
    );
  });
  const savingsRateDelta = computed(() => {
    const cur = savingsRateInfo.value;
    const prev = savingsRatePrev.value;
    if (cur === null || prev === null) return null;
    return momChange(cur.pct, prev.pct);
  });
  const spendVsBudget = computed(() =>
    vsBudget(accounts.value, transactions.value, liveMonthBudgets.value, liveMonth.value),
  );

  const accountGrowth = computed(() =>
    accountGrowthSeries(accounts.value, transactions.value, statsMonths.value, liveMonth.value),
  );

  let inFlight: Promise<void> | null = null;

  function load(): Promise<void> {
    inFlight ??= runLoad().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  async function ensureLoaded(): Promise<void> {
    if (!loaded.value) await load();
  }

  async function runLoad(): Promise<void> {
    const db = await getDb();
    const [accs, cats, allBuds, pre, gls, rec, inv, items, dLogs, swps, txns] = await Promise.all([
      createAccountsRepo(db).list(),
      createCategoriesRepo(db).list(),
      createBudgetsRepo(db).list(),
      createSplitPresetsRepo(db).list(),
      createGoalsRepo(db).list(),
      createRecurringRepo(db).list(),
      createInvestmentValuesRepo(db).list(),
      createSavedItemsRepo(db).list(),
      createDiscountLogsRepo(db).list(),
      createSweepsRepo(db).list(),
      createTransactionsRepo(db).list(),
    ]);
    accounts.value = accs;
    categories.value = cats;
    allBudgets.value = allBuds;
    presets.value = pre;
    goals.value = gls;
    recurring.value = rec;
    investmentValues.value = inv;
    savedItems.value = items;
    discountLogs.value = dLogs;
    sweeps.value = swps;
    transactions.value = txns;
    await runRecurring();
    loaded.value = true;
  }

  async function refreshTransactions(db: SqlDriver): Promise<void> {
    transactions.value = await createTransactionsRepo(db).list();
  }

  async function addTransaction(input: NewTransaction): Promise<Transaction> {
    const db = await getDb();
    const { recurring_id = null, saved_item_id = null, discount_rule_id = null, ...fields } = input;
    const txn: Transaction = {
      id: crypto.randomUUID(),
      discount_rule_id,
      recurring_id,
      saved_item_id,
      ...fields,
    };
    await createTransactionsRepo(db).create(txn);
    await refreshTransactions(db);
    if (saved_item_id !== null) await recordSavedItemUse(saved_item_id, txn.amount, txn.date);
    return txn;
  }

  async function updateTransaction(txn: Transaction): Promise<void> {
    const db = await getDb();
    await createTransactionsRepo(db).update(txn);
    await refreshTransactions(db);
  }

  async function deleteTransaction(id: string): Promise<void> {
    const db = await getDb();
    const sweepsRepo = createSweepsRepo(db);
    const hadSweep = sweeps.value.some((s) => s.transaction_id === id);
    await sweepsRepo.removeByTransactionId(id);
    await createTransactionsRepo(db).remove(id);
    if (hadSweep) sweeps.value = await sweepsRepo.list();
    transactions.value = transactions.value.filter((t) => t.id !== id);
  }

  async function restoreTransaction(txn: Transaction): Promise<void> {
    const db = await getDb();
    await createTransactionsRepo(db).create(txn);
    await refreshTransactions(db);
  }

  async function setMonth(next: string): Promise<void> {
    month.value = next;
  }

  async function setCap(categoryId: string, capCentavos: number, capMonth = month.value): Promise<void> {
    const db = await getDb();
    const repo = createBudgetsRepo(db);
    const existing = await repo.getByCategoryAndMonth(categoryId, capMonth);
    if (capCentavos <= 0) {
      if (existing) await repo.remove(existing.id);
    } else if (existing) {
      await repo.update({ ...existing, cap_amount: capCentavos });
    } else {
      await repo.create({ id: crypto.randomUUID(), category_id: categoryId, month: capMonth, cap_amount: capCentavos });
    }
    allBudgets.value = await repo.list();
  }

  async function applySplit(incomeTxn: Transaction, buckets: SplitBucket[]): Promise<void> {
    const result = allocateSplit(incomeTxn.amount, buckets);
    if (result.overAllocated) return;
    const db = await getDb();
    const budgetsRepo = createBudgetsRepo(db);
    const transactionsRepo = createTransactionsRepo(db);
    const incomeMonth = monthOf(incomeTxn.date);
    let touchedBudgets = false;
    let touchedTransactions = false;

    for (const { bucket, amount } of result.allocations) {
      if (bucket.target.type === 'budget') {
        const existing = await budgetsRepo.getByCategoryAndMonth(bucket.target.category_id, incomeMonth);
        if (amount <= 0) {
          if (existing) await budgetsRepo.remove(existing.id);
        } else if (existing) {
          await budgetsRepo.update({ ...existing, cap_amount: amount });
        } else {
          await budgetsRepo.create({
            id: crypto.randomUUID(),
            category_id: bucket.target.category_id,
            month: incomeMonth,
            cap_amount: amount,
          });
        }
        touchedBudgets = true;
      } else if (amount > 0 && bucket.target.account_id !== incomeTxn.account_id) {
        await transactionsRepo.create({
          id: crypto.randomUUID(),
          amount,
          kind: 'transfer',
          account_id: incomeTxn.account_id,
          to_account_id: bucket.target.account_id,
          category_id: null,
          date: incomeTxn.date,
          note: null,
          discount_rule_id: null,
          recurring_id: null,
          saved_item_id: null,
        });
        touchedTransactions = true;
      }
    }

    if (touchedBudgets) allBudgets.value = await budgetsRepo.list();
    if (touchedTransactions) await refreshTransactions(db);
  }

  async function addToGoal(goalId: string, sourceAccountId: string, amountCentavos: number): Promise<void> {
    const goal = goals.value.find((g) => g.id === goalId);
    if (!goal || goal.account_id === null || amountCentavos <= 0) return;
    if (sourceAccountId !== goal.account_id) {
      await addTransaction({
        amount: amountCentavos,
        kind: 'transfer',
        account_id: sourceAccountId,
        to_account_id: goal.account_id,
        category_id: null,
        date: today.value,
        note: `Goal: ${goal.name}`,
      });
    }
    const db = await getDb();
    const repo = createGoalsRepo(db);
    await repo.update({ ...goal, saved_amount: goal.saved_amount + amountCentavos });
    goals.value = await repo.list();
  }

  async function saveGoal(goal: Goal): Promise<void> {
    const db = await getDb();
    const repo = createGoalsRepo(db);
    if (await repo.getById(goal.id)) await repo.update(goal);
    else await repo.create(goal);
    goals.value = await repo.list();
  }

  async function deleteGoal(id: string): Promise<void> {
    const db = await getDb();
    const repo = createGoalsRepo(db);
    await repo.remove(id);
    goals.value = await repo.list();
  }

  async function logInvestmentValue(
    accountId: string,
    valueCentavos: number,
    valueMonth = liveMonth.value,
  ): Promise<void> {
    const db = await getDb();
    const repo = createInvestmentValuesRepo(db);
    const existing = await repo.getByAccountAndMonth(accountId, valueMonth);
    if (existing) {
      await repo.update({ ...existing, value: valueCentavos });
    } else {
      await repo.create({ id: crypto.randomUUID(), account_id: accountId, month: valueMonth, value: valueCentavos });
    }
    investmentValues.value = await repo.list();
  }

  const discountSavedThisYear = computed(() =>
    discountSaved(discountLogs.value, transactions.value, today.value.slice(0, 4)),
  );

  async function logDiscountedFare(input: {
    ruleId: string;
    baseCentavos: number;
    discountedCentavos: number;
    accountId: string;
    categoryId: string | null;
    date?: string;
    note?: string | null;
  }): Promise<Transaction> {
    const txn = await addTransaction({
      amount: input.discountedCentavos,
      kind: 'expense',
      account_id: input.accountId,
      to_account_id: null,
      category_id: input.categoryId,
      date: input.date ?? today.value,
      note: input.note ?? null,
      discount_rule_id: input.ruleId,
    });
    const db = await getDb();
    const repo = createDiscountLogsRepo(db);
    await repo.create({
      id: crypto.randomUUID(),
      transaction_id: txn.id,
      base_amount: input.baseCentavos,
    });
    discountLogs.value = await repo.list();
    return txn;
  }

  async function sweepUnderBudget(sourceAccountId: string, destinationAccountId: string): Promise<void> {
    const offer = underBudgetSweep.value;
    if (offer === null || sourceAccountId === destinationAccountId) return;
    const txn = await addTransaction({
      amount: offer.leftover,
      kind: 'transfer',
      account_id: sourceAccountId,
      to_account_id: destinationAccountId,
      category_id: null,
      date: today.value,
      note: `Under-budget sweep · ${offer.month}`,
    });
    const db = await getDb();
    const repo = createSweepsRepo(db);
    await repo.create({ id: crypto.randomUUID(), month: offer.month, transaction_id: txn.id });
    sweeps.value = await repo.list();
  }

  async function saveAccount(account: Account): Promise<void> {
    const db = await getDb();
    const repo = createAccountsRepo(db);
    const currentAccounts = await repo.list();
    const existing = currentAccounts.find((a) => a.id === account.id) ?? null;

    if (account.archived && existing && !existing.archived) {
      const activeCount = currentAccounts.filter((a) => !a.archived).length;
      if (activeCount <= 1) {
        throw new Error('Cannot archive the last active account.');
      }
    }

    if (existing) {
      await repo.update(account);
    } else {
      await repo.create(account);
    }
    accounts.value = await repo.list();
  }

  async function archiveAccount(id: string): Promise<void> {
    const target = accounts.value.find((a) => a.id === id);
    if (!target || target.archived) return;
    const activeCount = accounts.value.filter((a) => !a.archived).length;
    if (activeCount <= 1) {
      throw new Error('Cannot archive the last active account.');
    }
    const db = await getDb();
    const repo = createAccountsRepo(db);
    await repo.update({ ...target, archived: true });
    accounts.value = await repo.list();
  }

  async function saveSavedItem(item: SavedItem): Promise<void> {
    const db = await getDb();
    const repo = createSavedItemsRepo(db);
    if (await repo.getById(item.id)) {
      await repo.update(item);
    } else {
      await repo.create(item);
    }
    savedItems.value = await repo.list();
  }

  async function deleteSavedItem(id: string): Promise<void> {
    const db = await getDb();
    const repo = createSavedItemsRepo(db);
    await repo.remove(id);
    savedItems.value = await repo.list();
  }

  async function recordSavedItemUse(id: string, priceCentavos: number, atISO: string): Promise<void> {
    const db = await getDb();
    const repo = createSavedItemsRepo(db);
    const item = await repo.getById(id);
    if (item === null) return;
    await repo.update(touchSavedItem(item, priceCentavos, atISO));
    savedItems.value = await repo.list();
  }

  async function savePreset(name: string, buckets: SplitBucket[]): Promise<void> {
    const db = await getDb();
    const repo = createSplitPresetsRepo(db);
    await repo.create({ id: crypto.randomUUID(), name, buckets: JSON.stringify(buckets) });
    presets.value = await repo.list();
  }

  async function deletePreset(id: string): Promise<void> {
    const db = await getDb();
    const repo = createSplitPresetsRepo(db);
    await repo.remove(id);
    presets.value = await repo.list();
  }

  async function runRecurring(asOf = today.value): Promise<void> {
    const db = await getDb();
    const repo = createRecurringRepo(db);
    const transactionsRepo = createTransactionsRepo(db);
    const [currentAccounts, currentRecurring] = await Promise.all([
      createAccountsRepo(db).list(),
      repo.list(),
    ]);
    const accountsById = new Map(currentAccounts.map((a) => [a.id, a]));
    let posted = false;

    for (const r of currentRecurring) {
      if (!r.auto_post) continue;
      const tmpl = parseRecurringTemplate(r.template);
      if (tmpl === null) continue;
      if (hasMissingOrArchivedAccount(tmpl, accountsById)) continue;
      let current = r;
      while (current.next_due <= asOf && !loanExhausted(current)) {
        await transactionsRepo.create({
          id: crypto.randomUUID(),
          amount: tmpl.amount,
          kind: tmpl.kind,
          account_id: tmpl.account_id,
          to_account_id: tmpl.to_account_id,
          category_id: tmpl.category_id,
          date: current.next_due,
          note: tmpl.note,
          discount_rule_id: null,
          recurring_id: current.id,
          saved_item_id: null,
        });
        posted = true;
        current = advanceRecurring(current, tmpl);
        await repo.update(current);
      }
    }

    if (posted) {
      recurring.value = await repo.list();
      await refreshTransactions(db);
    } else {
      recurring.value = currentRecurring;
    }
  }

  async function logDue(recurringId: string): Promise<void> {
    const db = await getDb();
    const repo = createRecurringRepo(db);
    const r = await repo.getById(recurringId);
    if (r === null) return;
    const tmpl = parseRecurringTemplate(r.template);
    if (tmpl === null) return;
    const accountsRepo = createAccountsRepo(db);
    const from = await accountsRepo.getById(tmpl.account_id);
    if (!from || from.archived) return;
    if (tmpl.to_account_id !== null) {
      const to = await accountsRepo.getById(tmpl.to_account_id);
      if (!to || to.archived) return;
    }
    await addTransaction({
      amount: tmpl.amount,
      kind: tmpl.kind,
      account_id: tmpl.account_id,
      to_account_id: tmpl.to_account_id,
      category_id: tmpl.category_id,
      date: r.next_due,
      note: tmpl.note,
      recurring_id: r.id,
    });
    await repo.update(advanceRecurring(r, tmpl));
    recurring.value = await repo.list();
  }

  async function exportBackupJson(exportedAt = new Date().toISOString()): Promise<string> {
    const db = await getDb();
    const [
      accs, cats, txns, buds, gls, rec, items, pre, inv, dLogs, swps,
    ] = await Promise.all([
      createAccountsRepo(db).list(),
      createCategoriesRepo(db).list(),
      createTransactionsRepo(db).list(),
      createBudgetsRepo(db).list(),
      createGoalsRepo(db).list(),
      createRecurringRepo(db).list(),
      createSavedItemsRepo(db).list(),
      createSplitPresetsRepo(db).list(),
      createInvestmentValuesRepo(db).list(),
      createDiscountLogsRepo(db).list(),
      createSweepsRepo(db).list(),
    ]);
    const snapshot: LedgerSnapshot = {
      accounts: accs,
      categories: cats,
      transactions: txns,
      budgets: buds,
      goals: gls,
      recurring: rec,
      saved_items: items,
      split_presets: pre,
      investment_values: inv,
      discount_logs: dLogs,
      sweeps: swps,
    };
    return JSON.stringify(buildBackupPayload(snapshot, exportedAt), null, 2);
  }

  async function exportTransactionsCsv(): Promise<string> {
    await ensureLoaded();
    return transactionsToCsv(transactions.value, accounts.value, categories.value);
  }

  async function restoreBackup(payload: BackupPayload): Promise<void> {
    const db = await getDb();
    const t = payload.tables;

    const insertAll = async <T>(rows: T[], write: (row: T) => Promise<void>): Promise<void> => {
      for (const row of rows) await write(row);
    };

    await runInTransaction(db, async () => {
      const clearOrder = [
        'sweeps',
        'discount_logs',
        'investment_values',
        'transactions',
        'budgets',
        'goals',
        'recurring',
        'saved_items',
        'split_presets',
        'categories',
        'accounts',
      ] as const;
      for (const table of clearOrder) {
        await db.run(`DELETE FROM ${table}`);
      }

      const accountsRepo = createAccountsRepo(db);
      await insertAll(t.accounts, (row) => accountsRepo.create(row, { skipUniqueCheck: true }));
      await insertAll(t.categories, createCategoriesRepo(db).create);
      await insertAll(t.split_presets, createSplitPresetsRepo(db).create);
      await insertAll(t.saved_items, createSavedItemsRepo(db).create);
      await insertAll(t.recurring, createRecurringRepo(db).create);
      await insertAll(t.goals, createGoalsRepo(db).create);
      await insertAll(t.budgets, createBudgetsRepo(db).create);
      await insertAll(t.transactions, createTransactionsRepo(db).create);
      await insertAll(t.investment_values, createInvestmentValuesRepo(db).create);
      await insertAll(t.discount_logs, createDiscountLogsRepo(db).create);
      await insertAll(t.sweeps, createSweepsRepo(db).create);
    });

    await load();
  }

  return {
    accounts, categories, transactions, budgets, allBudgets, liveMonthBudgets, presets, goals, recurring, investmentValues, savedItems, discountLogs, discountRules, discountRulesVersion, sweeps, month, today, liveMonth, recent, monthRecent, hubGauge, loaded,
    accountBalances, spendSlices, capTotal, budgetDonut, remainingBudget,
    capsByCategory, spentByCappedCategory, usedByCategory, daysLeft, safeSpendToday,
    daySpends, dayCap, monthCells, weekDays, weekTotal, previousWeekTotal, weekChange, weekAverage,
    savingsAccountsView, totalSavedAmount, savingsRateInfo, goalAvgContribution, goalProjections,
    investmentsView, creditCardsView, cardHealthByAccount,
    duesRows, duesTotal, duesStillDue, duesNextMonth, dueDates, autoTransferByAccount,
    statsMonths, savingsTrend, savingsTrendComparison, expenseTrend, netTrend,
    savingsTrendChange, expenseTrendChange, netTrendChange, savingsRateDelta, spendVsBudget,
    discountSavedThisYear, accountGrowth,
    savingStreak, streakWeekBars, milestoneRows, nextMilestone, underBudgetSweep,
    load, ensureLoaded, refreshToday, addTransaction, updateTransaction, deleteTransaction, restoreTransaction, setMonth,
    setCap, applySplit, savePreset, deletePreset,
    addToGoal, saveGoal, deleteGoal, logInvestmentValue, runRecurring, logDue,
    saveSavedItem, deleteSavedItem, recordSavedItemUse, logDiscountedFare, sweepUnderBudget,
    saveAccount, archiveAccount, exportBackupJson, exportTransactionsCsv, restoreBackup,
  };
});
