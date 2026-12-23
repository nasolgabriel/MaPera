<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { useOnboardingStore } from '../stores/onboarding';
import { useThemeStore } from '../stores/theme';
import { registerDismiss, sheetOpen } from '../composables/useSheetGuard';
import CategoryIcon from '../components/CategoryIcon.vue';
import DonutChart from '../components/DonutChart.vue';
import DuesCard from '../components/DuesCard.vue';
import DuesSheet from '../components/DuesSheet.vue';
import MonthBanner from '../components/MonthBanner.vue';
import SpendGraph from '../components/SpendGraph.vue';
import { hasFailingCheck } from '../domain/credit';
import { essenceVars } from '../theme/essence';
import type { DonutSlice } from '../components/DonutChart.vue';
import type { Account, Transaction } from '../db/repositories/types';

const router = useRouter();
const store = useLedgerStore();
const onboarding = useOnboardingStore();
const theme = useThemeStore();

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

const SLICE_COLORS_LIGHT = ['#1E3A6E', '#3E7CB1', '#2B9377', '#D99B16', '#7A5EA8', '#526078'];
const SLICE_COLORS_DARK = ['#7FA3E0', '#4BB3FD', '#4CC383', '#FFC93E', '#A78BFA', '#93A4BE'];
const sliceColors = computed(() => (theme.resolved === 'dark' ? SLICE_COLORS_DARK : SLICE_COLORS_LIGHT));
const uncategorizedColor = computed(() => (theme.resolved === 'dark' ? '#5A6885' : '#94A3B8'));
const unspentColor = computed(() => (theme.resolved === 'dark' ? '#23314D' : '#E1E7F0'));
const UNCAT_KEY = '__uncategorized__';

const TYPE_SHORT: Record<Account['type'], string> = {
  cash: 'Cash',
  ewallet: 'E-wallet',
  bank: 'Bank',
  investment: 'Invest',
  credit_card: 'Card',
};

const categoryName = computed(() => new Map(store.categories.map((c) => [c.id, c.name])));
const categoryIcon = computed(() => new Map(store.categories.map((c) => [c.id, c.icon])));
const accountName = computed(() => new Map(store.accounts.map((a) => [a.id, a.name])));
const activeAccounts = computed(() => store.accounts.filter((a) => !a.archived));

function cardAlert(accountId: string): boolean {
  const health = store.cardHealthByAccount.get(accountId);
  return health !== undefined && hasFailingCheck(health);
}

const monthLabel = computed(() => {
  const [y, m] = store.month.split('-').map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
});

function shiftMonth(delta: number): void {
  const [y, m] = store.month.split('-').map(Number);
  const d = new Date(y!, m! - 1 + delta, 1);
  const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  filter.value = null;
  bannerOpen.value = false;
  void store.setMonth(next);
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
    label: `${sliceName(s.category_id)} ${pesoWhole(s.amount)}`,
  })),
);

const legend = computed(() =>
  store.budgetDonut.slices.map((s, i) => ({
    key: s.category_id ?? UNCAT_KEY,
    id: s.category_id,
    name: sliceName(s.category_id),
    amount: pesoCompact(s.amount),
    color: sliceColor(s.category_id, i),
  })),
);

function pesoWhole(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  const abs = Math.abs(centavos);
  const opts =
    abs % 100 === 0
      ? { maximumFractionDigits: 0 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return `${sign}₱ ${(abs / 100).toLocaleString('en-PH', opts)}`;
}

function pesoCompact(centavos: number): string {
  const pesos = Math.abs(centavos) / 100;
  if (pesos >= 1000) {
    const k = pesos / 1000;
    return `₱${k.toFixed(k % 1 === 0 ? 0 : 1)}k`;
  }
  return `₱${Math.round(pesos)}`;
}

function accountBalanceText(accountId: string): string {
  const c = store.accountBalances.get(accountId) ?? 0;
  const sign = c < 0 ? '−' : '';
  const abs = Math.abs(c) / 100;
  return `${sign}₱${abs.toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function rowAmount(t: Transaction): string {
  const n = (t.amount / 100).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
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

function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
}

// ── Dues sheet ──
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

// ── Month calendar banner ──
const bannerOpen = ref(false);
const selectedDay = ref<string | null>(null);

function toggleBanner(): void {
  bannerOpen.value = !bannerOpen.value;
  if (bannerOpen.value) selectedDay.value = filter.value?.kind === 'day' ? filter.value.date : null;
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

// ── Filter ──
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
  if (f.kind === 'day') return shortDate(f.date);
  return f.id === null ? 'Uncategorized' : categoryName.value.get(f.id) ?? '?';
});

const visibleTxns = computed<Transaction[]>(() => {
  const f = filter.value;
  if (f === null) return store.monthRecent;
  if (f.kind === 'day') return store.transactions.filter((t) => t.date === f.date);
  return store.transactions.filter(
    (t) => t.kind === 'expense' && t.category_id === f.id && t.date.slice(0, 7) === store.month,
  );
});

// ── Swipe-to-delete ──
const REVEAL = 88;
const openId = ref<string | null>(null);
const dragId = ref<string | null>(null);
const dragDx = ref(0);
let startX = 0;
let startY = 0;
let axisLocked: 'none' | 'x' | 'y' = 'none';
let dragged = false;

const undoTxn = ref<Transaction | null>(null);
let undoTimer: number | undefined;
let unregisterBannerDismiss: (() => void) | null = null;

watch(bannerOpen, (open) => {
  unregisterBannerDismiss?.();
  unregisterBannerDismiss = open ? registerDismiss(() => { bannerOpen.value = false; }) : null;
});

function rowOffset(id: string): number {
  const base = openId.value === id ? -REVEAL : 0;
  const dx = dragId.value === id ? dragDx.value : 0;
  return Math.max(-REVEAL, Math.min(0, base + dx));
}

function onRowPointerDown(e: PointerEvent, id: string): void {
  dragId.value = id;
  dragDx.value = 0;
  startX = e.clientX;
  startY = e.clientY;
  axisLocked = 'none';
  dragged = false;
}

function onRowPointerMove(e: PointerEvent): void {
  if (dragId.value === null || axisLocked === 'y') return;
  const dx = e.clientX - startX;
  const dy = e.clientY - startY;
  if (axisLocked === 'none') {
    if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
      axisLocked = 'y';
      dragId.value = null;
      dragDx.value = 0;
      return;
    }
    if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
      axisLocked = 'x';
      dragged = true;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } else {
      return;
    }
  }
  dragDx.value = dx;
}

function resetRowDrag(): void {
  dragId.value = null;
  dragDx.value = 0;
  axisLocked = 'none';
}

function onRowPointerUp(id: string): void {
  if (dragId.value === null) return;
  if (axisLocked === 'x') {
    openId.value = rowOffset(id) < -REVEAL / 2 ? id : null;
  }
  resetRowDrag();
}

function onRowClick(id: string): void {
  if (dragged) return;
  if (openId.value !== null) {
    openId.value = null;
    return;
  }
  void router.push({ path: '/log', query: { txn: id } });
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
  document.addEventListener('pointerdown', onDocumentPointerDown);
  document.addEventListener('keydown', onKeydown);
  if (!store.loaded) await store.load();
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  document.removeEventListener('keydown', onKeydown);
  unregisterBannerDismiss?.();
  if (undoTimer !== undefined) window.clearTimeout(undoTimer);
});
</script>

<template>
  <main class="screen">
    <!-- Sticky Header: Month Switcher + Explicit Caps Action -->
    <header class="top">
      <div class="month-nav" data-tour-id="month">
        <button class="month-arrow" type="button" aria-label="Previous month" @click="shiftMonth(-1)">‹</button>
        <div class="chip-wrap" @pointerdown.stop>
          <button
            type="button"
            class="month-chip"
            :class="{ open: bannerOpen }"
            :aria-expanded="bannerOpen"
            aria-label="Open month calendar"
            @click="toggleBanner"
          >
            <CategoryIcon name="calendar" :size="15" :stroke-width="1.9" />
            <span class="month-label">{{ monthLabel }}</span>
          </button>
        </div>
        <button class="month-arrow" type="button" aria-label="Next month" @click="shiftMonth(1)">›</button>
      </div>

      <Transition name="banner">
        <MonthBanner
          v-if="bannerOpen"
          :cells="store.monthCells"
          :due-dates="store.dueDates"
          :selected-date="selectedDay"
          @select="onDaySelect"
          @whole-month="onWholeMonth"
          @dismiss="bannerOpen = false"
        />
      </Transition>

      <button type="button" class="caps-pill" aria-label="Edit budget caps" @click="router.push('/caps')">
        <CategoryIcon name="sliders" :size="15" :stroke-width="2" />
        <span>Caps</span>
      </button>
    </header>

    <!-- Optional Guided Tour Offer Card (post-onboarding, pending tour) -->
    <section v-if="showTourOffer" class="ui-card tour-offer" aria-label="Quick app guide">
      <div class="tour-offer-copy">
        <span class="tour-offer-title">Want a quick 7-stop tour?</span>
        <span class="tour-offer-sub">See the calendar, donut filters, wallets, Hub, savings, stats, and tools.</span>
      </div>
      <div class="tour-offer-actions">
        <button type="button" class="tour-offer-dismiss" @click="onboarding.skipTour(false)">Not now</button>
        <button type="button" class="tour-offer-start" @click="onboarding.startTour()">Start tour</button>
      </div>
    </section>

    <!-- Group 1: Monthly Budget Overview Card -->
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
              {{ pesoWhole(store.remainingBudget) }}
            </span>
            <span class="hero-sub">
              of <span class="mono">{{ pesoWhole(store.capTotal) }}</span> monthly cap
            </span>
            <span v-if="store.safeSpendToday !== null" class="safe-badge mono">
              {{ pesoWhole(store.safeSpendToday) }}/day safe spend
            </span>
          </template>
          <template v-else>
            <span class="hero-heading">Spent this month</span>
            <span class="hero-value amount">{{ pesoWhole(totalSpent) }}</span>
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

    <!-- Group 2: Accounts & Monthly Commitments -->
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
          :is="a.type === 'credit_card' ? 'button' : 'div'"
          v-for="a in activeAccounts"
          :key="a.id"
          class="acct-chip essence"
          :class="{ card: a.type === 'credit_card', alert: cardAlert(a.id) }"
          :style="essenceVars(a.essence_color)"
          :aria-label="a.type === 'credit_card' ? `${a.name} card health` : undefined"
          @click="a.type === 'credit_card' ? router.push('/card') : undefined"
        >
          <div class="acct-chip-top">
            <i class="acct-dot" aria-hidden="true"></i>
            <span class="acct-type">{{ cardAlert(a.id) ? 'Check card' : TYPE_SHORT[a.type] }}</span>
          </div>
          <div class="acct-chip-bottom">
            <div class="acct-name">{{ a.name }}</div>
            <div
              class="acct-balance mono"
              :class="{ negative: (store.accountBalances.get(a.id) ?? 0) < 0 }"
            >
              {{ accountBalanceText(a.id) }}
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

    <!-- Group 3: Recent Activity -->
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
          <li v-for="t in visibleTxns" :key="t.id" class="txn">
            <button type="button" class="txn-delete" :aria-label="`Delete ${rowTitle(t)}`" @click="remove(t.id)">
              Delete
            </button>
            <div
              class="txn-row"
              :class="{ dragging: dragId === t.id, transfer: t.kind === 'transfer' }"
              :style="{ transform: `translateX(${rowOffset(t.id)}px)` }"
              @pointerdown="onRowPointerDown($event, t.id)"
              @pointermove="onRowPointerMove"
              @pointerup="onRowPointerUp(t.id)"
              @pointercancel="resetRowDrag"
              @lostpointercapture="resetRowDrag"
              @click="onRowClick(t.id)"
            >
              <span class="txn-main">
                <span class="txn-badge" :class="{ transfer: t.kind === 'transfer', income: t.kind === 'income' }">
                  <CategoryIcon :name="rowIcon(t)" :size="18" :stroke-width="1.9" />
                </span>
                <span class="txn-copy">
                  <span class="txn-title">{{ rowTitle(t) }}</span>
                  <span class="txn-sub">{{ rowSubline(t) }}</span>
                </span>
              </span>
              <span class="txn-meta">
                <span :class="['txn-amount', 'mono', t.kind]">{{ rowAmount(t) }}</span>
                <span class="txn-date mono">{{ shortDate(t.date) }}</span>
              </span>
            </div>
          </li>
          <li v-if="visibleTxns.length === 0" class="empty">
            {{ filter === null ? 'No transactions yet — tap + Log below to add one.' : 'Nothing recorded for this filter.' }}
          </li>
        </ul>
      </div>
    </section>

    <!-- Group 4: Weekly Spending Pace -->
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
        :expanded="true"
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
}

:root[data-theme='dark'] .month-nav {
  border: 1px solid var(--color-border);
}

.chip-wrap {
  position: relative;
}

.month-arrow {
  min-width: 40px;
  min-height: 40px;
  border-radius: 50%;
  font-size: 18px;
  font-weight: 700;
  color: var(--color-textDim);
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard),
    color var(--dur-press) var(--ease-standard);
}

.month-arrow:active {
  transform: scale(0.95);
}

.month-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  color: var(--color-primary);
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard),
    color var(--dur-press) var(--ease-standard);
}

.month-chip:active {
  transform: scale(0.95);
}

.month-chip.open {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.month-label {
  font-size: var(--text-base);
  font-weight: 700;
  color: var(--color-text);
}

.month-chip.open .month-label {
  color: var(--color-onPrimary);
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

/* Hero Card */
.hero-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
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

/* Accounts Strip */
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

/* Activity List */
.txn {
  position: relative;
  overflow: hidden;
}

.txn-delete {
  position: absolute;
  inset: 4px 0 4px auto;
  width: 84px;
  border-radius: 12px;
  background: var(--color-danger);
  color: #FFFFFF;
  font-size: var(--text-sm);
  font-weight: 700;
}

.txn-row {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  min-height: 58px;
  padding: 10px 0;
  background: var(--surface-card);
  cursor: pointer;
  touch-action: pan-y;
  transition: transform 0.18s ease;
}

.txn-row.dragging {
  transition: none;
}

.txn-main {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.txn-badge {
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--surface-danger-tint);
  color: var(--color-danger);
}

.txn-badge.income {
  background: var(--surface-success-tint);
  color: var(--color-success);
}

.txn-badge.transfer {
  background: var(--surface-accent-tint);
  color: var(--color-accentText);
}

.txn-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.txn-title {
  font-size: var(--text-base);
  font-weight: 700;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.txn-sub {
  font-size: var(--text-xs);
  color: var(--color-textDim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.txn-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  flex: none;
}

.txn-amount {
  font-size: var(--text-base);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-danger);
}

.txn-amount.income {
  color: var(--color-success);
}

.txn-amount.transfer {
  color: var(--color-accentText);
}

.txn-date {
  font-size: var(--text-xs);
  color: var(--color-textDim);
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
