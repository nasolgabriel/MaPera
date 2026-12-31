import { computed, type ComputedRef } from 'vue';
import type { InvestmentValue } from '../../db/repositories/types';
import { cardHealth } from '../../domain/credit';
import { formatMonthDay, shiftMonth } from '../../domain/dates';
import {
  dueNextMonth,
  dueThisMonth,
  duesTotal as sumDueRows,
  parseRecurringTemplate,
  stillDue as sumUnpaid,
} from '../../domain/dues';
import {
  milestones,
  streak,
  streakBars,
  sweepOffer as offerSweep,
  sweptWeekKeys,
  visibleMilestones,
} from '../../domain/gamification';
import { investmentSummary } from '../../domain/investments';
import { avgContribution, projectedGoalMonth, savingsRate } from '../../domain/savings';
import { income, isSavingsAccount, netSavingsFlow } from '../../domain/stats';
import { hasMissingOrArchivedAccount, type LedgerState } from './helpers';

export function createSavingsGrowthSlice(
  state: LedgerState,
  accountBalances: ComputedRef<Map<string, number>>,
) {
  const {
    accounts,
    categories,
    accountsByIdMap,
    transactions,
    monthTransactions,
    liveMonthTransactions,
    prevLiveMonthTransactions,
    goals,
    recurring,
    investmentValues,
    sweeps,
    balanceAdjustments,
    lastMonthBudgets,
    today,
    month,
    liveMonth,
  } = state;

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
      netSavingsFlow(accounts.value, liveMonthTransactions.value, liveMonth.value),
      income(accounts.value, liveMonthTransactions.value, liveMonth.value),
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
    offerSweep(
      accounts.value,
      prevLiveMonthTransactions.value,
      lastMonthBudgets.value,
      today.value,
      sweptMonths.value,
    ),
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
        const prev = latest
          ? snaps.find((v) => v.month === shiftMonth(latest.month, -1)) ?? null
          : null;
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
    const mIncome = income(accounts.value, monthTransactions.value, month.value);
    return cards.map((a) =>
      cardHealth(
        a,
        accounts.value,
        transactions.value,
        month.value,
        mIncome,
        today.value,
        categories.value,
        balanceAdjustments.value,
      ),
    );
  });
  const cardHealthByAccount = computed(
    () => new Map(creditCardsView.value.map((c) => [c.account.id, c])),
  );

  const duesRows = computed(() =>
    dueThisMonth(recurring.value, monthTransactions.value, month.value, accounts.value),
  );
  const duesTotal = computed(() => sumDueRows(duesRows.value));
  const duesStillDue = computed(() => sumUnpaid(duesRows.value));
  const duesNextMonth = computed(() => dueNextMonth(recurring.value, month.value, accounts.value));
  const dueDates = computed(() => duesRows.value.map((r) => formatMonthDay(month.value, r.dueDay)));
  const autoTransferByAccount = computed(() => {
    const byId = accountsByIdMap.value;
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

  return {
    savingsAccountsView,
    totalSavedAmount,
    savingsRateInfo,
    goalAvgContribution,
    goalProjections,
    savingStreak,
    streakWeekBars,
    milestoneRows,
    nextMilestone,
    underBudgetSweep,
    investmentsView,
    creditCardsView,
    cardHealthByAccount,
    duesRows,
    duesTotal,
    duesStillDue,
    duesNextMonth,
    dueDates,
    autoTransferByAccount,
  };
}
