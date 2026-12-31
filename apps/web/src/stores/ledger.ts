import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import discountRulesFile from '../data/discountRules.json';
import type {
  Account,
  BalanceAdjustment,
  Budget,
  Category,
  DiscountLog,
  Goal,
  InvestmentValue,
  Recurring,
  SavedItem,
  SplitPreset,
  Sweep,
  Transaction,
} from '../db/repositories/types';
import { monthOf, shiftMonth } from '../domain/dates';
import type { DiscountRule, DiscountRuleSet } from '../domain/discounts';
import { activeAccountIds } from '../domain/stats';
import { localTodayISO } from '../utils/dateFormat';
import { createBudgetSlice } from './ledger/budgetSlice';
import { EMPTY_BUDGETS, EMPTY_TXNS, type LedgerState } from './ledger/helpers';
import { createLedgerMutations } from './ledger/mutations';
import { createSavingsGrowthSlice } from './ledger/savingsGrowthSlice';
import { createStatsSlice } from './ledger/statsSlice';

export type { CapUpdate, NewBalanceAdjustment, NewTransaction } from './ledger/helpers';

export const useLedgerStore = defineStore('ledger', () => {
  const accounts = shallowRef<Account[]>([]);
  const categories = shallowRef<Category[]>([]);
  const transactions = shallowRef<Transaction[]>([]);
  const presets = shallowRef<SplitPreset[]>([]);
  const goals = shallowRef<Goal[]>([]);
  const recurring = shallowRef<Recurring[]>([]);
  const investmentValues = shallowRef<InvestmentValue[]>([]);
  const savedItems = shallowRef<SavedItem[]>([]);
  const discountLogs = shallowRef<DiscountLog[]>([]);
  const sweeps = shallowRef<Sweep[]>([]);
  const balanceAdjustments = shallowRef<BalanceAdjustment[]>([]);
  const allBudgets = shallowRef<Budget[]>([]);
  const discountRules: DiscountRule[] = (discountRulesFile as DiscountRuleSet).rules;
  const discountRulesVersion = (discountRulesFile as DiscountRuleSet).version;

  const today = ref(localTodayISO());
  const liveMonth = computed(() => monthOf(today.value));
  const prevLiveMonth = computed(() => shiftMonth(liveMonth.value, -1));
  const month = ref(liveMonth.value);
  const loaded = ref(false);

  const accountsByIdMap = computed(() => new Map(accounts.value.map((a) => [a.id, a])));
  const activeAccountIdsSet = computed(() => activeAccountIds(accounts.value));

  const transactionsByMonth = computed(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of transactions.value) {
      const m = monthOf(t.date);
      let bucket = map.get(m);
      if (bucket === undefined) {
        bucket = [];
        map.set(m, bucket);
      }
      bucket.push(t);
    }
    return map;
  });

  const budgetsByMonth = computed(() => {
    const map = new Map<string, Budget[]>();
    for (const b of allBudgets.value) {
      let bucket = map.get(b.month);
      if (bucket === undefined) {
        bucket = [];
        map.set(b.month, bucket);
      }
      bucket.push(b);
    }
    return map;
  });

  const monthTransactions = computed(() => transactionsByMonth.value.get(month.value) ?? EMPTY_TXNS);
  const liveMonthTransactions = computed(
    () => transactionsByMonth.value.get(liveMonth.value) ?? EMPTY_TXNS,
  );
  const prevLiveMonthTransactions = computed(
    () => transactionsByMonth.value.get(prevLiveMonth.value) ?? EMPTY_TXNS,
  );

  const budgets = computed(() => budgetsByMonth.value.get(month.value) ?? EMPTY_BUDGETS);
  const liveMonthBudgets = computed(
    () => budgetsByMonth.value.get(liveMonth.value) ?? EMPTY_BUDGETS,
  );
  const lastMonthBudgets = computed(
    () => budgetsByMonth.value.get(prevLiveMonth.value) ?? EMPTY_BUDGETS,
  );

  watch(liveMonth, (now, was) => {
    if (month.value === was) month.value = now;
  });

  function refreshToday(): void {
    today.value = localTodayISO();
  }

  const state: LedgerState = {
    accounts,
    categories,
    transactions,
    presets,
    goals,
    recurring,
    investmentValues,
    savedItems,
    discountLogs,
    sweeps,
    balanceAdjustments,
    allBudgets,
    today,
    month,
    loaded,
    liveMonth,
    prevLiveMonth,
    accountsByIdMap,
    activeAccountIdsSet,
    monthTransactions,
    liveMonthTransactions,
    prevLiveMonthTransactions,
    budgets,
    liveMonthBudgets,
    lastMonthBudgets,
  };

  const budgetSlice = createBudgetSlice(state);
  const savingsGrowthSlice = createSavingsGrowthSlice(state, budgetSlice.accountBalances);
  const statsSlice = createStatsSlice(state, savingsGrowthSlice.savingsRateInfo);
  const mutations = createLedgerMutations(state, savingsGrowthSlice.underBudgetSweep);

  return {
    accounts,
    categories,
    transactions,
    monthTransactions,
    accountsByIdMap,
    activeAccountIdsSet,
    budgets,
    allBudgets,
    liveMonthBudgets,
    presets,
    goals,
    recurring,
    investmentValues,
    savedItems,
    discountLogs,
    discountRules,
    discountRulesVersion,
    sweeps,
    balanceAdjustments,
    month,
    today,
    liveMonth,
    loaded,
    refreshToday,
    ...budgetSlice,
    ...savingsGrowthSlice,
    ...statsSlice,
    ...mutations,
  };
});