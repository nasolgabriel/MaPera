<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { useOnboardingStore } from '../stores/onboarding';
import { registerDismiss, sheetOpen } from '../composables/useSheetGuard';
import { useSwipeReveal } from '../composables/useSwipeReveal';
import CategoryIcon from '../components/CategoryIcon.vue';
import DonutChart from '../components/DonutChart.vue';
import DuesCard from '../components/DuesCard.vue';
import SettingsButton from '../components/SettingsButton.vue';
import SpendGraph from '../components/SpendGraph.vue';
import TransactionRow, { type TransactionRowItem } from '../components/TransactionRow.vue';

const loadDuesSheet = () => import('../components/DuesSheet.vue');
const loadMonthBanner = () => import('../components/MonthBanner.vue');
const DuesSheet = defineAsyncComponent(loadDuesSheet);
const MonthBanner = defineAsyncComponent(loadMonthBanner);
import { hasFailingCheck } from '../domain/credit';
import { monthOf, shiftMonth as shiftYearMonth } from '../domain/dates';
import { essenceVars } from '../theme/essence';
import { ACCOUNT_TYPE_SHORT } from '../utils/accountDisplay';
import { formatMonthLong, formatShortDate } from '../utils/dateFormat';
import {
  formatPesoShort,
  formatPesoSpaced,
  formatPesoTrimmed,
  formatPesos2Dec,
} from '../utils/money';
import type { DonutSlice } from '../components/DonutChart.vue';
import type { Transaction } from '../db/repositories/types';

const router = useRouter();
const store = useLedgerStore();
const onboarding = useOnboardingStore();

const homeHintDismissed = ref(false);
const showTourOffer = computed(
  () =>
    onboarding.status === 'done' &&
    onboarding.tourStatus === 'pending' &&
    !onboarding.tourActive,
);
const showHomeHint = computed(
  () =>
    store.transactions.length === 0 &&
    !onboarding.tourActive &&
    undoTxn.value === null &&
    !duesOpen.value &&
    !bannerOpen.value &&
    !sheetOpen.value &&
    !homeHintDismissed.value,
);

const SLICE_COLORS_DARK = ['#7FA3E0', '#4BB3FD', '#4CC383', '#FFC93E', '#A78BFA', '#93A4BE'];
const sliceColors = computed(() => SLICE_COLORS_DARK);
const uncategorizedColor = computed(() => '#93A4BE');
const unspentColor = computed(() => 'rgba(255, 255, 255, 0.14)');
const UNCAT_KEY = '__uncategorized__';

const categoryName = computed(() => new Map(store.categories.map((c) => [c.id, c.name])));
const categoryIcon = computed(() => new Map(store.categories.map((c) => [c.id, c.icon])));
const accountName = computed(() => new Map(store.accounts.map((a) => [a.id, a.name])));
const activeAccounts = computed(() => store.accounts.filter((a) => !a.archived));

const accountChips = computed(() =>
  activeAccounts.value.map((a) => {
    const health = store.cardHealthByAccount.get(a.id);
    const alert = health !== undefined && hasFailingCheck(health);
    const balance = store.accountBalances.get(a.id) ?? 0;
    return {
      account: a,
      isCard: a.type === 'credit_card',
      alert,
      style: essenceVars(a.essence_color),
      typeLabel: alert ? 'Check card' : ACCOUNT_TYPE_SHORT[a.type],
      balanceText: formatPesoTrimmed(balance),
      negative: balance < 0,
    };
  }),
);

const monthName = computed(() => formatMonthLong(store.month));
const monthYear = computed(() => store.month.slice(0, 4));
const monthLabel = computed(() => `${monthName.value} ${monthYear.value}`);

const dayEntryCounts = computed(() => {
  const counts = new Map<string, number>();
  for (const t of store.monthTransactions) {
    if (t.kind !== 'expense') continue;
    counts.set(t.date, (counts.get(t.date) ?? 0) + 1);
  }
  return counts;
});

const activeMonths = computed(() => {
  const set = new Set<string>();
  for (const t of store.transactions) {
    set.add(monthOf(t.date));
  }
  return set;
});

function shiftMonth(delta: number): void {
  const next = shiftYearMonth(store.month, delta);
  filter.value = null;
  selectedDay.value = null;
  void store.setMonth(next);
}

function onSetMonth(ym: string): void {
  filter.value = null;
  selectedDay.value = null;
  void store.setMonth(ym);
}

const totalSpent = computed(() => store.budgetDonut.totalSpent);

const spentPctLabel = computed(() =>
  store.budgetDonut.spentPct === null ? null : `${store.budgetDonut.spentPct}%`,
);

function sliceColor(categoryId: string | null, index: number): string {
  return categoryId === null
    ? uncategorizedColor.value
    : sliceColors.value[index % sliceColors.value.length]!;
}

function sliceName(categoryId: string | null): string {
  return categoryId === null ? 'Uncategorized' : categoryName.value.get(categoryId) ?? '?';
}

const donutSlices = computed<DonutSlice[]>(() =>
  store.budgetDonut.slices.map((s, i) => ({
    key: s.category_id ?? UNCAT_KEY,
    fraction: s.fraction,
    color: sliceColor(s.category_id, i),
    label: `${sliceName(s.category_id)} ${formatPesoSpaced(s.amount)}`,
  })),
);

const legend = computed(() =>
  store.budgetDonut.slices.map((s, i) => ({
    key: s.category_id ?? UNCAT_KEY,
    id: s.category_id,
    name: sliceName(s.category_id),
    amount: formatPesoShort(s.amount),
    color: sliceColor(s.category_id, i),
  })),
);

function rowAmount(t: Transaction): string {
  const n = formatPesos2Dec(t.amount);
  if (t.kind === 'expense') return `−₱${n}`;
  if (t.kind === 'income') return `+₱${n}`;
  return `₱${n}`;
}

function rowTitle(t: Transaction): string {
  if (t.note) return t.note;
  if (t.kind === 'transfer') return `Transfer to ${accountName.value.get(t.to_account_id ?? '') ?? 'account'}`;
  if (t.category_id) return categoryName.value.get(t.category_id) ?? 'Transaction';
  return t.kind === 'income' ? 'Income' : 'Expense';
}

function rowSubline(t: Transaction): string {
  const from = accountName.value.get(t.account_id) ?? 'Account';
  if (t.kind === 'transfer') {
    const to = accountName.value.get(t.to_account_id ?? '') ?? 'Savings';
    return `${from} → ${to}`;
  }
  const cat = t.category_id ? categoryName.value.get(t.category_id) : null;
  return cat ? `${cat} · ${from}` : from;
}

function rowIcon(t: Transaction): string {
  if (t.kind === 'transfer') return 'transfer';
  if (t.category_id) return categoryIcon.value.get(t.category_id) ?? 'tag';
  return t.kind === 'income' ? 'briefcase' : 'receipt';
}

const duesOpen = ref(false);
const loggingDueId = ref<string | null>(null);
const duesPaidCount = computed(() => store.duesRows.filter((r) => r.paid).length);

async function onLogDue(id: string): Promise<void> {
  if (loggingDueId.value !== null) return;
  loggingDueId.value = id;
  try {
    await store.logDue(id);
  } finally {
    loggingDueId.value = null;
  }
}

const bannerOpen = ref(false);
const selectedDay = ref<string | null>(null);

function toggleBanner(): void {
  bannerOpen.value = !bannerOpen.value;
  if (bannerOpen.value) selectedDay.value = filter.value?.kind === 'day' ? filter.value.date : null;
}

function onDayPreview(date: string): void {
  selectedDay.value = date;
}

function onDaySelect(date: string): void {
  if (selectedDay.value !== date) {
    selectedDay.value = date;
    return;
  }
  filter.value = { kind: 'day', date };
  openId.value = null;
  bannerOpen.value = false;
}

function onWholeMonth(): void {
  selectedDay.value = null;
  filter.value = null;
  bannerOpen.value = false;
}

function onDocumentPointerDown(): void {
  bannerOpen.value = false;
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') bannerOpen.value = false;
}

type Filter = { kind: 'category'; id: string | null } | { kind: 'day'; date: string };
const filter = ref<Filter | null>(null);

function isCategoryFiltered(id: string | null): boolean {
  return filter.value?.kind === 'category' && filter.value.id === id;
}

function onSliceSelect(key: string): void {
  const id = key === UNCAT_KEY ? null : key;
  const current = filter.value;
  filter.value = current?.kind === 'category' && current.id === id ? null : { kind: 'category', id };
  openId.value = null;
}

const filterLabel = computed(() => {
  const f = filter.value;
  if (f === null) return null;
  if (f.kind === 'day') return formatShortDate(f.date);
  return f.id === null ? 'Uncategorized' : categoryName.value.get(f.id) ?? '?';
});

const visibleTxns = computed<Transaction[]>(() => {
  const f = filter.value;
  if (f === null) return store.monthRecent;
  if (f.kind === 'day') {
    const pool = monthOf(f.date) === store.month ? store.monthTransactions : store.transactions;
    return pool.filter((t) => t.date === f.date);
  }
  return store.monthTransactions.filter((t) => t.kind === 'expense' && t.category_id === f.id);
});

const txnRows = computed<TransactionRowItem[]>(() =>
  visibleTxns.value.map((t) => ({
    id: t.id,
    kind: t.kind,
    title: rowTitle(t),
    subline: rowSubline(t),
    icon: rowIcon(t),
    amount: rowAmount(t),
    date: formatShortDate(t.date),
  })),
);

const {
  openId,
  dragId,
  rowOffset,
  onRowPointerDown,
  onRowPointerMove,
  onRowPointerUp,
  resetRowDrag,
  consumeRowClick,
} = useSwipeReveal(88);

const undoTxn = ref<Transaction | null>(null);
let undoTimer: number | undefined;
let unregisterBannerDismiss: (() => void) | null = null;

let bannerListenersBound = false;

function bindBannerListeners(): void {
  if (bannerListenersBound) return;
  bannerListenersBound = true;
  document.addEventListener('pointerdown', onDocumentPointerDown);
  document.addEventListener('keydown', onKeydown);
}

function unbindBannerListeners(): void {
  if (!bannerListenersBound) return;
  bannerListenersBound = false;
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  document.removeEventListener('keydown', onKeydown);
}

watch(bannerOpen, (open) => {
  unregisterBannerDismiss?.();
  unregisterBannerDismiss = open ? registerDismiss(() => { bannerOpen.value = false; }) : null;
  if (open) bindBannerListeners();
  else unbindBannerListeners();
});

function onRowClick(id: string): void {
  consumeRowClick(() => {
    void router.push({ path: '/log', query: { txn: id } });
  });
}

async function remove(id: string): Promise<void> {
  openId.value = null;
  const target = store.transactions.find((t) => t.id === id) ?? null;
  await store.deleteTransaction(id);
  if (target === null) return;
  undoTxn.value = target;
  if (undoTimer !== undefined) window.clearTimeout(undoTimer);
  undoTimer = window.setTimeout(() => {
    undoTxn.value = null;
    undoTimer = undefined;
  }, 4000);
}

async function undoRemove(): Promise<void> {
  const txn = undoTxn.value;
  if (txn === null) return;
  if (undoTimer !== undefined) {
    window.clearTimeout(undoTimer);
    undoTimer = undefined;
  }
  undoTxn.value = null;
  await store.restoreTransaction(txn);
}

onMounted(async () => {
  await store.ensureLoaded();
  void loadMonthBanner();
  if (store.duesRows.length > 0) void loadDuesSheet();
});

onBeforeUnmount(() => {
  unbindBannerListeners();
  unregisterBannerDismiss?.();
  if (undoTimer !== undefined) window.clearTimeout(undoTimer);
});
</script><template>
  <main class="screen">
    <header class="top">
      <div class="month-nav" :class="{ open: bannerOpen }" data-tour-id="month" @pointerdown.stop>
        <button class="month-arrow" type="button" aria-label="Previous month" @click="shiftMonth(-1)">
          <CategoryIcon name="chevron-left" :size="16" :stroke-width="2.2" />
        </button>
        <div class="chip-wrap">
          <button
            type="button"
            class="month-chip"
            :class="{ open: bannerOpen }"
            :aria-expanded="bannerOpen"
            aria-label="Open month calendar"
            @click="toggleBanner"
          >
            <span class="month-year mono">{{ monthYear }}</span>
            <span class="month-label">
              <span>{{ monthName }}</span>
              <CategoryIcon name="chevron-down" :size="13" :stroke-width="2.3" class="month-chev" />
            </span>
          </button>
        </div>
        <button class="month-arrow" type="button" aria-label="Next month" @click="shiftMonth(1)">
          <CategoryIcon name="chevron-right" :size="16" :stroke-width="2.2" />
        </button>
      </div>

      <Transition name="banner">
        <MonthBanner
          v-if="bannerOpen"
          :month="store.month"
          :today="store.today"
          :cells="store.monthCells"
          :due-dates="store.dueDates"
          :selected-date="selectedDay"
          :entry-counts="dayEntryCounts"
          :active-months="activeMonths"
          @preview="onDayPreview"
          @select="onDaySelect"
          @set-month="onSetMonth"
          @whole-month="onWholeMonth"
        />
      </Transition>

      <div class="top-actions">
        <button type="button" class="caps-pill" aria-label="Edit budget caps" @click="router.push('/caps')">
          <CategoryIcon name="sliders" :size="15" :stroke-width="2" />
          <span>Caps</span>
        </button>
        <SettingsButton compact />
      </div>
    </header>

    <section v-if="showTourOffer" class="ui-card tour-offer" aria-label="Quick app guide">
      <div class="tour-offer-copy">
        <span class="tour-offer-title">Take a 1-minute tour?</span>
        <span class="tour-offer-sub">Walk through the main screens and navigation dock.</span>
      </div>
      <div class="tour-offer-actions">
        <button type="button" class="tour-offer-dismiss" @click="onboarding.skipTour(false)">Not now</button>
        <button type="button" class="tour-offer-start" @click="onboarding.startTour()">Start tour</button>
      </div>
    </section>

    <section class="ui-card hero-card" data-tour-id="donut">
      <div class="hero-split">
        <DonutChart :slices="donutSlices" :size="122" :track-color="unspentColor" @select="onSliceSelect">
          <button type="button" class="donut-center" aria-label="Budget caps" @click="router.push('/caps')">
            <template v-if="spentPctLabel !== null">
              <span class="donut-pct-label">Spent</span>
              <span class="donut-pct amount">{{ spentPctLabel }}</span>
            </template>
            <template v-else>
              <span class="donut-pct-label">Caps</span>
              <span class="donut-pct">Set</span>
            </template>
          </button>
        </DonutChart>

        <div class="hero-summary">
          <template v-if="store.capTotal > 0">
            <span class="hero-heading">Remaining budget</span>
            <span :class="['hero-value', 'amount', { over: store.remainingBudget < 0 }]">
              {{ formatPesoSpaced(store.remainingBudget) }}
            </span>
            <span class="hero-sub">
              of <span class="mono">{{ formatPesoSpaced(store.capTotal) }}</span> monthly cap
            </span>
            <span v-if="store.safeSpendToday !== null" class="safe-badge mono">
              {{ formatPesoSpaced(store.safeSpendToday) }}/day safe spend
            </span>
          </template>
          <template v-else>
            <span class="hero-heading">Spent this month</span>
            <span class="hero-value amount">{{ formatPesoSpaced(totalSpent) }}</span>
            <span class="hero-sub">no caps set · tap Caps to add</span>
          </template>
        </div>
      </div>

      <div v-if="legend.length > 0" class="legend">
        <button
          v-for="item in legend"
          :key="item.key"
          type="button"
          class="legend-pill"
          :class="{ active: isCategoryFiltered(item.id) }"
          @click="onSliceSelect(item.key)"
        >
          <i class="legend-swatch" :style="{ background: isCategoryFiltered(item.id) ? '#FFC93E' : item.color }"></i>
          <span>{{ item.name }}</span>
          <span class="legend-amt mono">{{ item.amount }}</span>
        </button>
      </div>
    </section>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Your accounts ({{ activeAccounts.length }})</h2>
        <button type="button" class="ui-group-action" @click="router.push('/accounts')">
          <span>Manage</span>
          <CategoryIcon name="arrow-right" :size="14" :stroke-width="2" />
        </button>
      </div>

      <div class="chips-scroll" data-tour-id="wallets">
        <component
          :is="chip.isCard ? 'button' : 'div'"
          v-for="chip in accountChips"
          :key="chip.account.id"
          class="acct-chip essence"
          :class="{ card: chip.isCard, alert: chip.alert }"
          :style="chip.style"
          :aria-label="chip.isCard ? `${chip.account.name} card health` : undefined"
          @click="chip.isCard ? router.push('/card') : undefined"
        >
          <div class="acct-chip-top">
            <i class="acct-dot" aria-hidden="true"></i>
            <span class="acct-type">{{ chip.typeLabel }}</span>
          </div>
          <div class="acct-chip-bottom">
            <div class="acct-name">{{ chip.account.name }}</div>
            <div
              class="acct-balance mono"
              :class="{ negative: chip.negative }"
            >
              {{ chip.balanceText }}
            </div>
          </div>
        </component>
      </div>

      <DuesCard
        v-if="store.duesRows.length > 0"
        :total="store.duesTotal"
        :paid-count="duesPaidCount"
        :due-count="store.duesRows.length"
        @open="duesOpen = true"
      />
    </section>

    <section class="ui-group">
      <div class="ui-group-head">
        <template v-if="filter === null">
          <h2 class="ui-group-title">Activity</h2>
          <span class="ui-group-meta">this month</span>
        </template>
        <template v-else>
          <h2 class="ui-group-title">{{ filter.kind === 'day' ? filterLabel : `${filterLabel} · ${monthLabel}` }}</h2>
          <button type="button" class="ui-group-action" aria-label="Clear filter" @click="filter = null">
            <span>Clear</span>
            <span aria-hidden="true">✕</span>
          </button>
        </template>
      </div>

      <div class="ui-card-flush">
        <ul class="txns ui-divider-list">
          <TransactionRow
            v-for="t in txnRows"
            :key="t.id"
            :row="t"
            :dragging="dragId === t.id"
            :offset="rowOffset(t.id)"
            @pointerdown="onRowPointerDown($event, t.id)"
            @pointermove="onRowPointerMove"
            @pointerup="onRowPointerUp(t.id)"
            @pointercancel="resetRowDrag"
            @click="onRowClick(t.id)"
            @delete="remove(t.id)"
          />
          <li v-if="txnRows.length === 0" class="empty">
            {{ filter === null ? 'No transactions yet. Tap + below to add one.' : 'Nothing recorded for this filter.' }}
          </li>
        </ul>
      </div>
    </section>

    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Weekly pace</h2>
      </div>
      <SpendGraph
        :days="store.weekDays"
        :average="store.weekAverage"
        :change-pct="store.weekChange"
        :day-cap="store.dayCap"
        :today-date="store.today"
      />
    </section>

    <Transition name="sheet">
      <DuesSheet
        v-if="duesOpen"
        :rows="store.duesRows"
        :total="store.duesTotal"
        :still-due="store.duesStillDue"
        :month="store.month"
        :next-month="store.duesNextMonth"
        :busy-id="loggingDueId"
        @log-due="onLogDue"
        @close="duesOpen = false"
      />
    </Transition>

    <div v-if="undoTxn !== null" class="undo-toast" role="status" aria-live="polite">
      <span class="undo-label">Deleted {{ rowTitle(undoTxn) }}</span>
      <button type="button" class="undo-btn" @click="undoRemove">Undo</button>
    </div>

    <div v-if="showHomeHint" class="home-hint" role="status">
      <span class="home-hint-text">Tap to log your first peso</span>
      <CategoryIcon name="arrow-down" :size="14" :stroke-width="2.2" class="home-hint-arrow" />
      <button
        type="button"
        class="home-hint-dismiss"
        aria-label="Dismiss hint"
        @click="homeHintDismissed = true"
      >
        <CategoryIcon name="x" :size="14" :stroke-width="2.2" />
      </button>
    </div>
  </main>
</template>

<style scoped>
.screen {
  max-width: 480px;
  margin: 0 auto;
  padding: 10px 16px calc(128px + var(--safe-bottom));
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.top {
  position: sticky;
  top: var(--safe-top);
  z-index: 20;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  background: var(--surface-canvas);
  padding: 4px 0 6px;
}

.month-nav {
  display: inline-flex;
  align-items: center;
  background: var(--surface-card);
  border-radius: var(--radius-pill);
  padding: 2px;
  box-shadow: var(--shadow-card);
  transition: border-color var(--dur-press) var(--ease-standard);
}

:root[data-theme='dark'] .month-nav {
  border: 1px solid var(--color-border);
}

:root[data-theme='dark'] .month-nav.open {
  border-color: var(--color-primary);
}

.month-nav.open {
  box-shadow: var(--shadow-card), 0 0 0 1px var(--color-primary);
}

.chip-wrap {
  position: relative;
}

.month-arrow {
  min-width: 38px;
  min-height: 40px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--color-textDim);
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard),
    color var(--dur-press) var(--ease-standard);
}

.month-arrow:active {
  transform: scale(0.94);
}

.month-chip {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  min-width: 128px;
  min-height: 40px;
  padding: 2px 12px;
  border-radius: var(--radius-pill);
  color: var(--color-text);
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard),
    color var(--dur-press) var(--ease-standard);
}

.month-chip:active {
  transform: scale(0.96);
}

.month-chip.open {
  background: var(--surface-subtle);
  color: var(--color-primary);
}

.month-year {
  font-size: 0.65rem;
  font-weight: 600;
  line-height: 1;
  color: var(--color-textDim);
}

.month-chip.open .month-year {
  color: var(--color-primary);
  opacity: 0.85;
}

.month-label {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: var(--text-base);
  font-weight: 800;
  line-height: 1.15;
  color: var(--color-text);
  white-space: nowrap;
}

.month-chip.open .month-label {
  color: var(--color-primary);
}

.month-chev {
  transition: transform var(--dur-move) var(--ease-standard);
}

.month-chip.open .month-chev {
  transform: rotate(180deg);
}

.caps-pill {
  min-height: 42px;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  background: var(--surface-card);
  color: var(--color-primary);
  font-size: var(--text-sm);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-shadow: var(--shadow-card);
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard),
    color var(--dur-press) var(--ease-standard);
}

.caps-pill:active {
  transform: scale(0.95);
}

:root[data-theme='dark'] .caps-pill {
  border: 1px solid var(--color-border);
}

.top-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.hero-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  background: linear-gradient(155deg, #16213A 0%, #1E3A6E 100%);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: #F8FAFC;
}

:root[data-theme='dark'] .hero-card {
  background: linear-gradient(155deg, #16223B 0%, #0F172A 100%);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.hero-card .donut-pct-label,
.hero-card .hero-heading {
  color: #93A4BE;
}

.hero-card .donut-pct,
.hero-card .hero-value {
  color: #F8FAFC;
}

.hero-card .hero-value.over {
  color: #F2746A;
}

.hero-card .hero-sub {
  color: #DCE4F2;
}

.hero-card .safe-badge {
  background: rgba(255, 201, 62, 0.16);
  color: #FFC93E;
}

.hero-card .legend {
  border-top-color: rgba(255, 255, 255, 0.1);
}

.hero-card .legend-pill {
  background: rgba(255, 255, 255, 0.08);
  color: #E7ECF5;
}

.hero-card .legend-pill.active {
  background: #FFC93E;
  color: #16213A;
}

.hero-split {
  display: flex;
  align-items: center;
  gap: 16px;
}

.donut-center {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  min-width: 44px;
  min-height: 44px;
  border-radius: 50%;
}

.donut-pct-label {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-textDim);
}

.donut-pct {
  font-size: var(--text-md);
  font-weight: 800;
  color: var(--color-text);
}

.hero-summary {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
}

.hero-heading {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}

.hero-value {
  font-size: var(--text-hero);
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -0.02em;
  color: var(--color-text);
}

.hero-value.over {
  color: var(--color-danger);
}

.hero-sub {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.safe-badge {
  margin-top: 4px;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--surface-accent-tint);
  color: var(--color-accentText);
  font-size: var(--text-xs);
  font-weight: 700;
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 12px;
  border-top: 1px solid var(--divider-subtle);
}

.legend-pill {
  min-height: 34px;
  min-width: 0;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-xs);
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard),
    color var(--dur-press) var(--ease-standard);
}

.legend-pill:active {
  transform: scale(0.95);
}

.legend-pill.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.legend-swatch {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}

.legend-amt {
  opacity: 0.8;
}

.chips-scroll {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: none;
}

.chips-scroll::-webkit-scrollbar {
  display: none;
}

.acct-chip {
  flex: 1 0 auto;
  min-width: 128px;
  border-radius: 16px;
  background: var(--surface-card);
  border: 1px solid var(--color-border);
  border-left: 3.5px solid var(--essence);
  box-shadow: var(--shadow-card);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
}

.acct-chip.card {
  text-align: left;
  transition: transform var(--dur-press) var(--ease-standard);
}

.acct-chip.card:active {
  transform: scale(0.98);
}

.acct-chip.alert {
  border: 1.5px solid var(--color-danger);
  background: var(--surface-danger-tint);
}

.acct-chip-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.acct-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--essence);
}

.acct-chip.alert .acct-dot {
  background: var(--color-danger);
}

.acct-type {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-textDim);
}

.acct-chip.alert .acct-type,
.acct-chip.alert .acct-name,
.acct-chip.alert .acct-balance {
  color: var(--color-danger);
}

.acct-name {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}

.acct-balance {
  font-size: var(--text-md);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-text);
  margin-top: 1px;
}

.acct-balance.negative {
  color: var(--color-danger);
}

.empty {
  padding: 18px 2px;
  font-size: var(--text-base);
  color: var(--color-textDim);
}

.undo-toast {
  position: fixed;
  left: 50%;
  bottom: calc(96px + var(--safe-bottom));
  transform: translateX(-50%);
  z-index: 40;
  width: calc(100% - 32px);
  max-width: 448px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 8px 6px 16px;
  border-radius: 16px;
  background: #131C31;
  color: #FFFFFF;
  box-shadow: var(--shadow-float);
}

.undo-label {
  font-size: var(--text-sm);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.undo-btn {
  flex: none;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 12px;
  color: #FFC93E;
  font-size: var(--text-sm);
  font-weight: 800;
}

.tour-offer {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.tour-offer-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.tour-offer-title {
  font-size: var(--text-md);
  font-weight: 700;
  color: var(--color-text);
}

.tour-offer-sub {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.tour-offer-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.tour-offer-dismiss {
  min-height: 40px;
  padding: 0 14px;
  border-radius: 12px;
  background: var(--surface-subtle);
  color: var(--color-textDim);
  font-size: var(--text-sm);
  font-weight: 600;
}

.tour-offer-start {
  min-height: 40px;
  padding: 0 16px;
  border-radius: 12px;
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-sm);
  font-weight: 700;
}

.home-hint {
  position: fixed;
  left: 50%;
  bottom: calc(96px + var(--safe-bottom));
  transform: translateX(-50%);
  z-index: 39;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: calc(100% - 32px);
  padding: 4px 6px 4px 14px;
  border-radius: var(--radius-pill);
  background: var(--hero-bg);
  border: var(--hero-border);
  color: #FCFCFD;
  box-shadow: var(--shadow-float);
  font-size: var(--text-xs);
  font-weight: 600;
  white-space: nowrap;
}

.home-hint-text {
  line-height: 1.2;
}

.home-hint-arrow {
  color: #FFC93E;
  flex: none;
}

.home-hint-dismiss {
  min-width: 36px;
  min-height: 36px;
  border-radius: 50%;
  color: rgba(252, 252, 253, 0.78);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}

@media (prefers-reduced-motion: reduce) {
  .txn-row,
  .acct-chip.card {
    transition: none;
  }

  .month-arrow,
  .month-chip,
  .caps-pill,
  .legend-pill {
    transition-property: background-color, color !important;
    transition-duration: 120ms !important;
  }

  .month-arrow:active,
  .month-chip:active,
  .caps-pill:active,
  .legend-pill:active,
  .acct-chip.card:active {
    transform: none !important;
  }
}
</style>
