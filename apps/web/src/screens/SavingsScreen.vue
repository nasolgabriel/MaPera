<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { useThemeStore } from '../stores/theme';
import CategoryIcon from '../components/CategoryIcon.vue';
import GoalRing from '../components/GoalRing.vue';
import AddToGoalSheet from '../components/AddToGoalSheet.vue';
import GoalEditorSheet from '../components/GoalEditorSheet.vue';
import InvestmentValueSheet from '../components/InvestmentValueSheet.vue';
import { goalFraction, goalToGo } from '../domain/savings';
import { essenceFor, essenceInk, essenceVars } from '../theme/essence';
import type { Account, Goal } from '../db/repositories/types';

const store = useLedgerStore();
const theme = useThemeStore();
const router = useRouter();

const TYPE_LABEL: Record<Account['type'], string> = {
  cash: 'Cash',
  ewallet: 'E-wallet',
  bank: 'Bank',
  investment: 'Investment',
  credit_card: 'Credit card',
};

function pesoWhole(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  const abs = Math.abs(centavos);
  const opts =
    abs % 100 === 0
      ? { maximumFractionDigits: 0 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return `${sign}₱ ${(abs / 100).toLocaleString('en-PH', opts)}`;
}

function balanceText(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  const abs = Math.abs(centavos) / 100;
  return `${sign}₱${abs.toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function monthText(month: string | null): string {
  if (month === null) return '—';
  const [y, m] = month.split('-').map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString('en-PH', { month: 'short', year: 'numeric' });
}

function ordinal(day: number): string {
  const tens = day % 100;
  if (tens >= 11 && tens <= 13) return `${day}th`;
  return `${day}${['th', 'st', 'nd', 'rd'][day % 10] ?? 'th'}`;
}

function autoBadge(accountId: string): string | null {
  const t = store.autoTransferByAccount.get(accountId);
  if (!t) return null;
  return `Auto ₱${(t.amount / 100).toLocaleString('en-PH', { maximumFractionDigits: 0 })} / ${ordinal(t.dueDay)}`;
}

type InvestView = (typeof store)['investmentsView'][number];
const investByAccount = computed(() => new Map(store.investmentsView.map((i) => [i.account.id, i])));

function returnsLabel(inv: InvestView): { text: string; tone: 'good' | 'bad' } | null {
  if (inv.returns === null) return null;
  const up = inv.returns >= 0;
  const pct = inv.returnPct;
  const pctText = pct === null ? '' : ` · ${pct.toFixed(pct % 1 === 0 ? 0 : 1)}%`;
  return { text: `${up ? '▲' : '▼'} ${pesoWhole(Math.abs(inv.returns))}${pctText}`, tone: up ? 'good' : 'bad' };
}

function growthLabel(inv: InvestView): string | null {
  if (inv.periodGrowth === null) return null;
  const sign = inv.periodGrowth >= 0 ? '+' : '−';
  return `${sign}${pesoWhole(Math.abs(inv.periodGrowth))} this month`;
}

const growthLine = computed(() => {
  const weeks = store.savingStreak.weeks;
  const streakText = weeks === 0 ? 'no streak yet' : `${weeks}-week streak`;
  const next = store.nextMilestone;
  if (next === null || next.toGo === null) return streakText;
  return `${streakText} · ₱${Math.round(next.toGo / 100).toLocaleString('en-PH')} to ${milestoneLabel(next.amount)} milestone`;
});

function milestoneLabel(amount: number): string {
  const pesos = amount / 100;
  return pesos >= 1000 ? `₱${pesos / 1000}k` : `₱${pesos}`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();
}

// ── sheets ──
const addingTo = ref<Goal | null>(null);
const editing = ref<Goal | null>(null);
const creating = ref(false);
const valuing = ref<Account | null>(null);
const addingGoal = ref(false);
const goalBusy = ref(false);
const valuingBusy = ref(false);

function openValue(account: Account): void {
  valuing.value = account;
}
async function onValueConfirm(value: number): Promise<void> {
  if (!valuing.value || valuingBusy.value) return;
  valuingBusy.value = true;
  try {
    await store.logInvestmentValue(valuing.value.id, value);
    valuing.value = null;
  } finally {
    valuingBusy.value = false;
  }
}

function openAdd(goal: Goal): void {
  addingTo.value = goal;
}
async function onAddConfirm(sourceId: string, amount: number): Promise<void> {
  if (!addingTo.value || addingGoal.value) return;
  addingGoal.value = true;
  try {
    await store.addToGoal(addingTo.value.id, sourceId, amount);
    addingTo.value = null;
  } finally {
    addingGoal.value = false;
  }
}
function openEdit(goal: Goal): void {
  editing.value = goal;
}
function openCreate(): void {
  creating.value = true;
}
async function onGoalSave(goal: Goal): Promise<void> {
  if (goalBusy.value) return;
  goalBusy.value = true;
  try {
    await store.saveGoal(goal);
    editing.value = null;
    creating.value = false;
  } finally {
    goalBusy.value = false;
  }
}
async function onGoalRemove(id: string): Promise<void> {
  if (goalBusy.value) return;
  goalBusy.value = true;
  try {
    await store.deleteGoal(id);
    editing.value = null;
  } finally {
    goalBusy.value = false;
  }
}

onMounted(async () => {
  if (!store.loaded) await store.load();
});
</script>

<template>
  <main class="screen">
    <h1 class="title">Savings</h1>

    <!-- Division 1: Total Savings Hero -->
    <section class="hero" data-tour-id="savings-hero">
      <span class="hero-label">Your total saved</span>
      <span class="hero-amount amount">{{ pesoWhole(store.totalSavedAmount) }}</span>
      <button type="button" class="hero-growth" aria-label="Growth rewards" @click="router.push('/growth')">
        <span>{{ growthLine }}</span>
        <span class="hero-growth-cta">
          <span>Growth</span>
          <CategoryIcon name="arrow-right" :size="15" :stroke-width="2" />
        </span>
      </button>
    </section>

    <!-- Division 2: Savings & Investment Accounts -->
    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Accounts ({{ store.savingsAccountsView.length }})</h2>
        <button type="button" class="ui-group-action" @click="router.push('/accounts')">
          <span>Manage</span>
          <CategoryIcon name="arrow-right" :size="14" :stroke-width="2" />
        </button>
      </div>

      <ul class="accounts">
        <li
          v-for="row in store.savingsAccountsView"
          :key="row.account.id"
          class="acct essence ui-card"
          :style="essenceVars(row.account.essence_color)"
        >
          <div class="acct-top">
            <div class="acct-lead">
              <span
                class="acct-avatar"
                :style="{ color: essenceInk(essenceFor(row.account.essence_color, theme.resolved)) }"
                aria-hidden="true"
              >{{ initials(row.account.name) }}</span>
              <div class="acct-info">
                <div class="acct-name">{{ row.account.name }}</div>
                <div class="acct-type">
                  {{ TYPE_LABEL[row.account.type] }}<template v-if="autoBadge(row.account.id)"> · <span class="auto-badge">{{ autoBadge(row.account.id) }}</span></template>
                </div>
              </div>
            </div>
            <div class="acct-balance amount">
              {{ balanceText(row.balance) }}
            </div>
          </div>

          <div v-if="investByAccount.get(row.account.id)" class="invest">
            <span v-if="investByAccount.get(row.account.id)!.marketValue !== null" class="invest-figs">
              <span>market <strong class="mono">{{ balanceText(investByAccount.get(row.account.id)!.marketValue!) }}</strong></span>
              <template v-if="returnsLabel(investByAccount.get(row.account.id)!)">
                <span class="ret mono" :class="returnsLabel(investByAccount.get(row.account.id)!)!.tone">
                  {{ returnsLabel(investByAccount.get(row.account.id)!)!.text }}
                </span>
              </template>
              <span v-if="growthLabel(investByAccount.get(row.account.id)!)" class="growth mono">
                {{ growthLabel(investByAccount.get(row.account.id)!) }}
              </span>
            </span>
            <span v-else class="invest-figs empty-value">No market value logged yet</span>
            <button type="button" class="log-value" @click="openValue(row.account)">
              {{ investByAccount.get(row.account.id)!.marketValue !== null ? 'update value' : 'log value' }}
            </button>
          </div>
        </li>

        <li v-if="store.savingsAccountsView.length === 0" class="empty-acct ui-card">
          <span>No savings accounts yet.</span>
          <button type="button" class="acct-link" @click="router.push('/accounts')">Add savings account</button>
        </li>
      </ul>
    </section>

    <!-- Division 3: Savings Goals -->
    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Goals ({{ store.goals.length }})</h2>
        <button type="button" class="ui-group-action new-goal" @click="openCreate">+ New goal</button>
      </div>

      <ul class="goals">
        <li v-for="g in store.goals" :key="g.id" class="goal ui-card">
          <button type="button" class="goal-main" :aria-label="`Edit ${g.name}`" @click="openEdit(g)">
            <GoalRing :fraction="goalFraction(g)" :size="46" />
            <span class="goal-text">
              <span class="goal-name">{{ g.name }}</span>
              <span class="goal-meta">
                <span class="mono">{{ pesoWhole(goalToGo(g)) }}</span> to go · Est. {{ monthText(store.goalProjections.get(g.id) ?? null) }}
              </span>
            </span>
          </button>
          <button type="button" class="goal-add" :aria-label="`Add to ${g.name}`" @click="openAdd(g)">+ add</button>
        </li>
        <li v-if="store.goals.length === 0" class="empty ui-card">
          No goals yet — tap “+ New goal” to start saving toward a target.
        </li>
      </ul>
    </section>

    <Transition name="sheet">
      <AddToGoalSheet
        v-if="addingTo"
        :key="addingTo.id"
        :goal="addingTo"
        :busy="addingGoal"
        @confirm="onAddConfirm"
        @close="addingTo = null"
      />
    </Transition>
    <Transition name="sheet">
      <GoalEditorSheet
        v-if="editing || creating"
        :key="editing ? editing.id : 'new'"
        :goal="editing"
        :busy="goalBusy"
        @save="onGoalSave"
        @remove="onGoalRemove"
        @close="editing = null; creating = false"
      />
    </Transition>
    <Transition name="sheet">
      <InvestmentValueSheet
        v-if="valuing"
        :key="valuing.id"
        :account="valuing"
        :current="investByAccount.get(valuing.id)?.marketValue ?? null"
        :busy="valuingBusy"
        @confirm="onValueConfirm"
        @close="valuing = null"
      />
    </Transition>
  </main>
</template>

<style scoped>
.screen {
  max-width: 480px;
  margin: 0 auto;
  padding: 14px 16px calc(108px + var(--safe-bottom));
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.title {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 800;
  letter-spacing: -0.02em;
}

.hero {
  border-radius: 20px;
  background: var(--hero-bg);
  border: var(--hero-border);
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  box-shadow: var(--shadow-card);
}

.hero-label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: #93A1B8;
}

.hero-amount {
  font-size: 30px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #FFC93E;
}

.hero-growth {
  margin-top: 8px;
  padding-top: 10px;
  min-height: 36px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
  font-size: var(--text-sm);
  color: #DCE4F2;
}

.hero-growth-cta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #FFC93E;
  font-weight: 700;
  flex: none;
}

.accounts,
.goals {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.acct {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 15px 16px;
}

.acct-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.acct-lead {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.acct-avatar {
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--essence);
  font-size: var(--text-xs);
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.acct-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.acct-name {
  font-size: var(--text-md);
  font-weight: 700;
  color: var(--color-text);
}

.acct-type {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.auto-badge {
  color: var(--color-accentText);
  font-weight: 600;
}

.acct-balance {
  font-size: var(--text-md);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-text);
  flex: none;
}

.invest {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--divider-subtle);
}

.invest-figs {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  font-size: var(--text-sm);
  color: var(--color-textDim);
  min-width: 0;
}

.invest-figs strong {
  color: var(--color-text);
}

.ret {
  font-weight: 700;
}

.ret.good {
  color: var(--color-success);
}

.ret.bad {
  color: var(--color-danger);
}

.growth {
  color: var(--color-textDim);
}

.empty-value {
  font-style: italic;
}

.log-value,
.acct-link {
  flex: none;
  min-height: 40px;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-primary);
  font-size: var(--text-sm);
  font-weight: 700;
  white-space: nowrap;
}

.empty-acct {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: var(--text-base);
  color: var(--color-textDim);
}

.goal {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
}

.goal-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  text-align: left;
}

.goal-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.goal-name {
  font-size: var(--text-md);
  font-weight: 700;
  color: var(--color-text);
}

.goal-meta {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.goal-add {
  flex: none;
  min-height: 40px;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-sm);
  font-weight: 700;
}

.empty {
  font-size: var(--text-base);
  color: var(--color-textDim);
}
</style>
