<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { hasFailingCheck } from '../domain/credit';
import AccountLines from '../components/AccountLines.vue';
import CategoryIcon from '../components/CategoryIcon.vue';
import LineChart from '../components/LineChart.vue';
import MonthBars from '../components/MonthBars.vue';
import SettingsButton from '../components/SettingsButton.vue';
import StatCard from '../components/StatCard.vue';
import { formatPesoRounded } from '../utils/money';

const store = useLedgerStore();
const router = useRouter();

type Tab = 'savings' | 'budget' | 'net';
const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'savings', label: 'Savings' },
  { id: 'budget', label: 'Budget' },
  { id: 'net', label: 'Net' },
];
const tab = ref<Tab>('savings');
const activeIndex = computed(() => TABS.findIndex((t) => t.id === tab.value));
const dir = ref<'slide-next' | 'slide-prev'>('slide-next');

function selectTab(id: Tab): void {
  const to = TABS.findIndex((t) => t.id === id);
  dir.value = to >= activeIndex.value ? 'slide-next' : 'slide-prev';
  tab.value = id;
}

const rateCard = computed(() => {
  const r = store.savingsRateInfo;
  if (r === null) return { value: '—', sub: 'No income this month' };
  const pct = r.pct.toFixed(r.pct % 1 === 0 ? 0 : 1);
  return { value: `${pct}%`, sub: `${r.level}${r.capped ? ' · capped' : ''}` };
});

const vsBudgetCard = computed(() => {
  const v = store.spendVsBudget;
  if (v === null) return { value: '—', sub: 'No caps set this month' };
  const r = Math.round(v);
  if (r === 0) return { value: 'On budget', sub: 'Spent matches caps' };
  return {
    value: `${Math.abs(r)}% ${r > 0 ? 'over' : 'under'}`,
    sub: r > 0 ? 'Over monthly caps' : 'Under monthly caps',
  };
});

const totalSavedText = computed(() => formatPesoRounded(store.totalSavedAmount));

const cardLink = computed(() => {
  const cards = store.creditCardsView;
  if (cards.length === 0) return null;
  const failing = cards.filter(hasFailingCheck).length;
  const anyPending = cards.some((c) => c.checks.paidInFull === 'pending');
  if (cards.length === 1) {
    const c = cards[0]!;
    return {
      name: c.account.name,
      status:
        failing > 0
          ? 'Needs attention'
          : c.checks.paidInFull === 'pending'
            ? 'Payment due'
            : c.healthy
              ? 'Card healthy'
              : 'Needs data',
      bad: failing > 0,
    };
  }
  return {
    name: `${cards.length} cards`,
    status:
      failing > 0
        ? `${failing} need attention`
        : anyPending
          ? 'Payment due'
          : cards.every((c) => c.healthy)
            ? 'All healthy'
            : 'Needs data',
    bad: failing > 0,
  };
});

onMounted(() => store.ensureLoaded());
</script><template>
  <main class="screen">
    <header class="root-head">
      <h1 class="title">Statistics</h1>
      <SettingsButton compact />
    </header>

    <div class="tabs" role="tablist" aria-label="Statistics view">
      <span class="tab-indicator" :style="{ '--i': activeIndex }" aria-hidden="true"></span>
      <button
        v-for="t in TABS"
        :key="t.id"
        type="button"
        class="tab"
        role="tab"
        :aria-selected="tab === t.id"
        :class="{ active: tab === t.id }"
        @click="selectTab(t.id)"
      >
        {{ t.label }}
      </button>
    </div>

    <Transition :name="dir" mode="out-in">
      <div class="panel" :key="tab">
        <template v-if="tab === 'savings'">
          <section class="ui-group">
            <div class="ui-group-head">
              <h2 class="ui-group-title">Savings Growth</h2>
              <span class="ui-group-meta">Total saved over time</span>
            </div>
            <div class="ui-card chart-card" data-tour-id="stats-bars">
              <p class="figure amount">
                {{ totalSavedText }} <span class="figure-sub">saved now</span>
              </p>
              <LineChart
                :points="store.savingsTrend"
                :comparison="store.savingsTrendComparison"
                label="Total saved"
                :change-pct="store.savingsTrendChange"
              />
            </div>
          </section>

          <section class="ui-group">
            <div class="ui-group-head">
              <h2 class="ui-group-title">Monthly Highlights</h2>
            </div>
            <div class="cards">
              <StatCard
                label="Savings rate"
                :value="rateCard.value"
                :sub="rateCard.sub"
                :delta="store.savingsRateDelta"
                good-direction="up"
              />
              <StatCard
                label="Spend vs budget"
                :value="vsBudgetCard.value"
                :sub="vsBudgetCard.sub"
              />
            </div>
          </section>

          <section v-if="store.accountGrowth.length > 0" class="ui-group">
            <div class="ui-group-head">
              <h2 class="ui-group-title">Account Breakdown</h2>
            </div>
            <div class="ui-card chart-card">
              <AccountLines :series="store.accountGrowth" label="Per-account growth" />
            </div>
          </section>

          <section class="ui-group">
            <div class="ui-group-head">
              <h2 class="ui-group-title">Monthly Spending</h2>
              <span class="ui-group-meta">Monthly totals</span>
            </div>
            <div class="ui-card chart-card">
              <MonthBars
                :points="store.expenseTrend"
                label="Spend by month"
                :change-pct="store.expenseTrendChange"
              />
            </div>
          </section>
        </template>

        <template v-else-if="tab === 'budget'">
          <section class="ui-group">
            <div class="ui-group-head">
              <h2 class="ui-group-title">Budget Standing</h2>
              <span class="ui-group-meta">Compared to your cap</span>
            </div>
            <StatCard
              label="Spend vs budget"
              :value="vsBudgetCard.value"
              :sub="vsBudgetCard.sub"
            />
          </section>

          <section class="ui-group">
            <div class="ui-group-head">
              <h2 class="ui-group-title">Monthly Spending</h2>
            </div>
            <div class="ui-card chart-card">
              <MonthBars
                :points="store.expenseTrend"
                label="Spend by month"
                :change-pct="store.expenseTrendChange"
              />
            </div>
          </section>

          <section v-if="cardLink" class="ui-group">
            <div class="ui-group-head">
              <h2 class="ui-group-title">Credit Cards</h2>
            </div>
            <button
              type="button"
              class="card-link ui-card"
              :class="{ bad: cardLink.bad }"
              @click="router.push('/card')"
            >
              <span class="card-link-lead">
                <span class="ui-icon-circle" :class="{ 'bad-icon': cardLink.bad }">
                  <CategoryIcon name="card" :size="19" />
                </span>
                <span class="card-link-text">
                  <span class="card-link-name">Card health · {{ cardLink.name }}</span>
                  <span class="card-link-status">{{ cardLink.status }}</span>
                </span>
              </span>
              <CategoryIcon name="arrow-right" :size="17" class="card-link-chevron" />
            </button>
          </section>
        </template>

        <template v-else>
          <section class="ui-group">
            <div class="ui-group-head">
              <h2 class="ui-group-title">Net Cash Flow</h2>
              <span class="ui-group-meta">Left after spending and saving</span>
            </div>
            <div class="ui-card chart-card">
              <MonthBars
                :points="store.netTrend"
                label="Free cash flow"
                :change-pct="store.netTrendChange"
              />
              <p class="note">
                Free cash flow = income − expenses − savings. Months below zero mean spending and
                saving exceeded that month's income.
              </p>
            </div>
          </section>
        </template>
      </div>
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
  gap: 16px;
}

.title {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 800;
  letter-spacing: -0.02em;
}

.tabs {
  position: relative;
  display: flex;
  padding: 4px;
  background: var(--surface-card);
  border-radius: var(--radius-pill);
  box-shadow: var(--shadow-card);
}

:root[data-theme='dark'] .tabs {
  border: 1px solid var(--color-border);
}

.tab-indicator {
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 4px;
  width: calc((100% - 8px) / 3);
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  transform: translateX(calc(var(--i) * 100%));
  transition: transform var(--dur-open) var(--ease-spring);
}

.tab {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 38px;
  min-width: 0;
  border-radius: var(--radius-pill);
  color: var(--color-textDim);
  font-size: var(--text-base);
  font-weight: 700;
  transition: color var(--dur-move) var(--ease-standard);
}

.tab.active {
  color: var(--color-onPrimary);
}

.slide-next-enter-active,
.slide-prev-enter-active {
  transition:
    opacity 220ms var(--ease-standard),
    transform 220ms var(--ease-standard);
}
.slide-next-leave-active,
.slide-prev-leave-active {
  transition:
    opacity 140ms var(--ease-standard),
    transform 140ms var(--ease-standard);
}
.slide-next-enter-from {
  opacity: 0;
  transform: translateX(14px);
}
.slide-next-leave-to {
  opacity: 0;
  transform: translateX(-14px);
}
.slide-prev-enter-from {
  opacity: 0;
  transform: translateX(-14px);
}
.slide-prev-leave-to {
  opacity: 0;
  transform: translateX(14px);
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.chart-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.figure {
  margin: 0;
  font-size: 24px;
  font-weight: 800;
  color: var(--color-accentText);
}

.figure-sub {
  font-family: 'Libre Franklin', system-ui, sans-serif;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}

.cards {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.note {
  margin: 0;
  padding-top: 10px;
  border-top: 1px solid var(--divider-subtle);
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--color-textDim);
}

.card-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  text-align: left;
  padding: 14px 16px;
}

.card-link.bad {
  border: 1.5px solid var(--color-danger);
}

.card-link-lead {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.bad-icon {
  background: var(--surface-danger-tint);
  color: var(--color-danger);
}

.card-link-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.card-link-name {
  font-size: var(--text-md);
  font-weight: 700;
  color: var(--color-text);
}

.card-link-status {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.card-link.bad .card-link-status {
  color: var(--color-danger);
  font-weight: 600;
}

.card-link-chevron {
  flex: none;
  color: var(--color-textDim);
}

@media (prefers-reduced-motion: reduce) {
  .tab-indicator {
    transition: none;
  }

  .slide-next-enter-from,
  .slide-next-leave-to,
  .slide-prev-enter-from,
  .slide-prev-leave-to {
    transform: none;
  }

  .slide-next-enter-active,
  .slide-next-leave-active,
  .slide-prev-enter-active,
  .slide-prev-leave-active,
  .tab {
    transition-property: opacity, color;
    transition-duration: 120ms;
  }
}
</style>
