import { computed, type ComputedRef } from 'vue';
import { vsBudget } from '../../domain/budgets';
import { discountSaved } from '../../domain/discounts';
import { savingsRate, type SavingsRate } from '../../domain/savings';
import {
  accountGrowthSeries,
  expenseSeries,
  monthKeys,
  netSeries,
  savingsComparison,
  savingsSeries,
} from '../../domain/statistics';
import { income, momChange, netSavingsFlow } from '../../domain/stats';
import { STATS_WINDOW, completedChange, type LedgerState } from './helpers';

export function createStatsSlice(
  state: LedgerState,
  savingsRateInfo: ComputedRef<SavingsRate | null>,
) {
  const {
    accounts,
    transactions,
    balanceAdjustments,
    liveMonthTransactions,
    prevLiveMonthTransactions,
    liveMonthBudgets,
    discountLogs,
    today,
    liveMonth,
    prevLiveMonth,
  } = state;

  const statsMonths = computed(() => monthKeys(liveMonth.value, STATS_WINDOW));
  const savingsTrend = computed(() =>
    savingsSeries(
      accounts.value,
      transactions.value,
      statsMonths.value,
      liveMonth.value,
      balanceAdjustments.value,
    ),
  );
  const savingsTrendComparison = computed(() =>
    savingsComparison(
      accounts.value,
      transactions.value,
      statsMonths.value,
      liveMonth.value,
      savingsTrend.value,
      balanceAdjustments.value,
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

  const savingsRatePrev = computed(() =>
    savingsRate(
      netSavingsFlow(accounts.value, prevLiveMonthTransactions.value, prevLiveMonth.value),
      income(accounts.value, prevLiveMonthTransactions.value, prevLiveMonth.value),
    ),
  );
  const savingsRateDelta = computed(() => {
    const cur = savingsRateInfo.value;
    const prev = savingsRatePrev.value;
    if (cur === null || prev === null) return null;
    return momChange(cur.pct, prev.pct);
  });
  const spendVsBudget = computed(() =>
    vsBudget(accounts.value, liveMonthTransactions.value, liveMonthBudgets.value, liveMonth.value),
  );
  const accountGrowth = computed(() =>
    accountGrowthSeries(
      accounts.value,
      transactions.value,
      statsMonths.value,
      liveMonth.value,
      balanceAdjustments.value,
    ),
  );
  const discountSavedThisYear = computed(() =>
    discountSaved(discountLogs.value, transactions.value, today.value.slice(0, 4)),
  );

  return {
    statsMonths,
    savingsTrend,
    savingsTrendComparison,
    expenseTrend,
    netTrend,
    savingsTrendChange,
    expenseTrendChange,
    netTrendChange,
    savingsRateDelta,
    spendVsBudget,
    accountGrowth,
    discountSavedThisYear,
  };
}
