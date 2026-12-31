import { computed } from 'vue';
import { budgetDonutSummary, spentByCategory, totalCap } from '../../domain/budgets';
import {
  addDays,
  averagePerDay,
  dailyCapAverage,
  daysInMonth,
  lastSevenDays,
  monthGrid,
  spendByDay,
  spendByDayInRange,
  sumSpend,
} from '../../domain/calendar';
import { formatMonthDay } from '../../domain/dates';
import { daysLeftInMonth } from '../../domain/split';
import { allAccountBalances, momChange } from '../../domain/stats';
import { RECENTS_LIMIT, type LedgerState } from './helpers';

export function createBudgetSlice(state: LedgerState) {
  const {
    accounts,
    transactions,
    balanceAdjustments,
    monthTransactions,
    budgets,
    today,
    month,
    liveMonth,
  } = state;

  const recent = computed(() => transactions.value.slice(0, RECENTS_LIMIT));
  const monthRecent = computed(() => monthTransactions.value.slice(0, RECENTS_LIMIT));

  const accountBalances = computed(() =>
    allAccountBalances(accounts.value, transactions.value, balanceAdjustments.value),
  );
  const spendSlices = computed(() =>
    spentByCategory(accounts.value, monthTransactions.value, month.value),
  );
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

  const daySpends = computed(() =>
    spendByDay(accounts.value, monthTransactions.value, month.value),
  );
  const dayCap = computed(() => dailyCapAverage(capTotal.value, month.value));
  const monthCells = computed(() =>
    monthGrid(month.value, today.value, daySpends.value, dayCap.value),
  );

  const weekEnd = computed(() =>
    month.value === liveMonth.value
      ? today.value
      : formatMonthDay(month.value, daysInMonth(month.value)),
  );
  const twoWeekSpends = computed(() =>
    spendByDayInRange(
      accounts.value,
      transactions.value,
      addDays(weekEnd.value, -13),
      weekEnd.value,
    ),
  );
  const weekDays = computed(() => lastSevenDays(twoWeekSpends.value, weekEnd.value));
  const previousWeekDays = computed(() =>
    lastSevenDays(twoWeekSpends.value, addDays(weekEnd.value, -7)),
  );
  const weekTotal = computed(() => sumSpend(weekDays.value));
  const previousWeekTotal = computed(() => sumSpend(previousWeekDays.value));
  const weekChange = computed(() => momChange(weekTotal.value, previousWeekTotal.value));
  const weekAverage = computed(() => averagePerDay(weekDays.value));

  return {
    recent,
    monthRecent,
    accountBalances,
    spendSlices,
    capTotal,
    budgetDonut,
    hubGauge,
    remainingBudget,
    capsByCategory,
    spentByCappedCategory,
    usedByCategory,
    daysLeft,
    safeSpendToday,
    daySpends,
    dayCap,
    monthCells,
    weekDays,
    weekTotal,
    previousWeekTotal,
    weekChange,
    weekAverage,
  };
}
