<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { useThemeStore } from '../stores/theme';
import { useBalanceAdjustment } from '../composables/useBalanceAdjustment';
import CategoryIcon from '../components/CategoryIcon.vue';
import GoalRing from '../components/GoalRing.vue';
import SettingsButton from '../components/SettingsButton.vue';
import AddToGoalSheet from '../components/AddToGoalSheet.vue';
import AdjustBalanceSheet from '../components/AdjustBalanceSheet.vue';
import GoalEditorSheet from '../components/GoalEditorSheet.vue';
import InvestmentValueSheet from '../components/InvestmentValueSheet.vue';
import { accountAdjustmentsSummary } from '../domain/adjustments';
import { goalFraction, goalToGo } from '../domain/savings';
import { essenceFor, essenceInk, essenceVars } from '../theme/essence';
import { ACCOUNT_TYPE_LABEL, accountInitials } from '../utils/accountDisplay';
import { formatMonthShortYear, ordinal } from '../utils/dateFormat';
import {
  formatMilestone,
  formatPesoSpaced,
  formatPesoTrimmed as balanceText,
  formatWholePesos,
} from '../utils/money';
import type { Account, Goal } from '../db/repositories/types';

const store = useLedgerStore();
const theme = useThemeStore();
const adjust = useBalanceAdjustment();
const router = useRouter();

type InvestView = (typeof store)['investmentsView'][number];
const investByAccount = computed(() => new Map(store.investmentsView.map((i) => [i.account.id, i])));

function returnsLabel(inv: InvestView): { text: string; tone: 'good' | 'bad' } | null {
  if (inv.returns === null) return null;
  const up = inv.returns >= 0;
  const pct = inv.returnPct;
  const pctText = pct === null ? '' : ` · ${pct.toFixed(pct % 1 === 0 ? 0 : 1)}%`;
  return { text: `${up ? '▲' : '▼'} ${formatPesoSpaced(Math.abs(inv.returns))}${pctText}`, tone: up ? 'good' : 'bad' };
}

function growthLabel(inv: InvestView): string | null {
  if (inv.periodGrowth === null) return null;
  const sign = inv.periodGrowth >= 0 ? '+' : '−';
  return `${sign}${formatPesoSpaced(Math.abs(inv.periodGrowth))} this month`;
}

const savingsRows = computed(() =>
  store.savingsAccountsView.map((row) => {
    const auto = store.autoTransferByAccount.get(row.account.id);
    const inv = investByAccount.value.get(row.account.id) ?? null;
    const adjSummary = accountAdjustmentsSummary(row.account.id, store.balanceAdjustments);
    return {
      account: row.account,
      balance: row.balance,
      style: essenceVars(row.account.essence_color),
      avatarColor: essenceInk(essenceFor(row.account.essence_color, theme.resolved)),
      initials: accountInitials(row.account.name),
      typeLabel: ACCOUNT_TYPE_LABEL[row.account.type],
      autoBadge: auto ? `Auto ₱${formatWholePesos(auto.amount)} / ${ordinal(auto.dueDay)}` : null,
      balanceLabel: balanceText(row.balance),
      interestLabel:
        adjSummary.interestEarned > 0
          ? `interest +${balanceText(adjSummary.interestEarned)}`
          : null,
      inv: inv
        ? {
            hasValue: inv.marketValue !== null,
            marketLabel: inv.marketValue !== null ? balanceText(inv.marketValue) : null,
            returns: returnsLabel(inv),
            growth: growthLabel(inv),
          }
        : null,
    };
  }),
);

const goalRows = computed(() =>
  store.goals.map((g) => {
    const proj = store.goalProjections.get(g.id) ?? null;
    return {
      goal: g,
      fraction: goalFraction(g),
      toGoLabel: formatPesoSpaced(goalToGo(g)),
      estLabel: proj === null ? '—' : formatMonthShortYear(proj),
    };
  }),
);

const growthLine = computed(() => {
  const weeks = store.savingStreak.weeks;
  const streakText = weeks === 0 ? 'no streak yet' : `${weeks}-week streak`;
  const next = store.nextMilestone;
  if (next === null || next.toGo === null) return streakText;
  return `${streakText} · ₱${formatWholePesos(next.toGo)} to ${formatMilestone(next.amount)} milestone`;
});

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

onMounted(() => store.ensureLoaded());
</script><template>
  <main class="screen">
    <header class="root-head">
      <h1 class="title">Savings</h1>
      <SettingsButton compact />
    </header>

    <section class="hero" data-tour-id="savings-hero">
      <span class="hero-label">Your total saved</span>
      <span class="hero-amount amount">{{ formatPesoSpaced(store.totalSavedAmount) }}</span>
      <button type="button" class="hero-growth" aria-label="Growth rewards" @click="router.push('/growth')">
        <span>{{ growthLine }}</span>
        <span class="hero-growth-cta">
          <span>Growth</span>
          <CategoryIcon name="arrow-right" :size="15" :stroke-width="2" />
        </span>
      </button>
    </section>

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
          v-for="row in savingsRows"
          :key="row.account.id"
          class="acct essence ui-card"
          :style="row.style"
        >
          <div class="acct-top">
            <div class="acct-lead">
              <span
                class="acct-avatar"
                :style="{ color: row.avatarColor }"
                aria-hidden="true"
              >{{ row.initials }}</span>
              <div class="acct-info">
                <div class="acct-name">{{ row.account.name }}</div>
                <div class="acct-type">
                  {{ row.typeLabel }}<template v-if="row.autoBadge"> · <span class="auto-badge">{{ row.autoBadge }}</span></template>
                </div>
              </div>
            </div>
            <div class="acct-balance amount">
              {{ row.balanceLabel }}
            </div>
          </div>

          <div v-if="row.inv" class="invest">
            <span v-if="row.inv.hasValue" class="invest-figs">
              <span>market <strong class="mono">{{ row.inv.marketLabel }}</strong></span>
              <template v-if="row.inv.returns">
                <span class="ret mono" :class="row.inv.returns.tone">
                  {{ row.inv.returns.text }}
                </span>
              </template>
              <span v-if="row.inv.growth" class="growth mono">
                {{ row.inv.growth }}
              </span>
            </span>
            <span v-else class="invest-figs empty-value">No market value logged yet</span>
            <div class="acct-actions">
              <button type="button" class="adjust-btn" @click="adjust.open(row.account)">
                adjust
              </button>
              <button type="button" class="log-value" @click="openValue(row.account)">
                {{ row.inv.hasValue ? 'update value' : 'log value' }}
              </button>
            </div>
          </div>
          <div v-else class="acct-footer">
            <span class="invest-figs">
              <span v-if="row.interestLabel" class="ret good mono">{{ row.interestLabel }}</span>
              <span v-else class="empty-value">Balance out of sync?</span>
            </span>
            <button type="button" class="adjust-btn" @click="adjust.open(row.account)">
              adjust
            </button>
          </div>
        </li>

        <li v-if="savingsRows.length === 0" class="empty-acct ui-card">
          <span>No savings accounts yet.</span>
          <button type="button" class="acct-link" @click="router.push('/accounts')">Add savings account</button>
        </li>
      </ul>
    </section>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Goals ({{ store.goals.length }})</h2>
        <button type="button" class="ui-group-action new-goal" @click="openCreate">+ New goal</button>
      </div>

      <ul class="goals">
        <li v-for="item in goalRows" :key="item.goal.id" class="goal ui-card">
          <button type="button" class="goal-main" :aria-label="`Edit ${item.goal.name}`" @click="openEdit(item.goal)">
            <GoalRing :fraction="item.fraction" :size="46" />
            <span class="goal-text">
              <span class="goal-name">{{ item.goal.name }}</span>
              <span class="goal-meta">
                <span class="mono">{{ item.toGoLabel }}</span> to go · Est. {{ item.estLabel }}
              </span>
            </span>
          </button>
          <button type="button" class="goal-add" :aria-label="`Add to ${item.goal.name}`" @click="openAdd(item.goal)">+ add</button>
        </li>
        <li v-if="goalRows.length === 0" class="empty ui-card">
          No goals yet. Tap + New goal to start one.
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
    <Transition name="sheet">
      <AdjustBalanceSheet
        v-if="adjust.adjusting.value"
        :key="adjust.adjusting.value.id"
        :account="adjust.adjusting.value"
        :current-balance="store.accountBalances.get(adjust.adjusting.value.id) ?? 0"
        :adjustments="store.balanceAdjustments"
        :today-iso="store.today"
        :busy="adjust.busy.value"
        :error="adjust.error.value"
        @confirm="adjust.confirm"
        @remove="adjust.remove"
        @close="adjust.close"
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

.invest,
.acct-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 10px;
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

.acct-actions {
  display: flex;
  gap: 6px;
  flex: none;
}

.log-value,
.adjust-btn,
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
