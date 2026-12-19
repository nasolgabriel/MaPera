<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import BackButton from '../components/BackButton.vue';
import { useReveal } from '../composables/useReveal';
import SweepSheet from '../components/SweepSheet.vue';
import type { MilestoneRow } from '../domain/gamification';

const store = useLedgerStore();

function pesoWhole(centavos: number): string {
  const abs = Math.abs(centavos);
  const opts =
    abs % 100 === 0
      ? { maximumFractionDigits: 0 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return `${centavos < 0 ? '−' : ''}₱${(abs / 100).toLocaleString('en-PH', opts)}`;
}

function milestoneLabel(amount: number): string {
  const pesos = amount / 100;
  return pesos >= 1000 ? `₱${pesos / 1000}k` : `₱${pesos}`;
}

function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString('en-PH', { month: 'long' });
}

const streakLabel = computed(() => {
  const n = store.savingStreak.weeks;
  return `${n} ${n === 1 ? 'week' : 'weeks'}`;
});

const revealed = useReveal(() => store.streakWeekBars.length > 0);

const rateLine = computed(() => {
  const cur = store.savingsRateInfo;
  if (cur === null) return 'No income logged this month';
  const pct = cur.pct.toFixed(cur.pct % 1 === 0 ? 0 : 1);
  const delta = store.savingsRateDelta;
  if (delta === null) return `${pct}% of income`;
  const rounded = Math.round(delta);
  if (rounded === 0) return `${pct}% of income · same as last month`;
  return `${pct}% of income · ${rounded > 0 ? '▲' : '▼'} ${Math.abs(rounded)}% vs last month`;
});

function milestoneMeta(row: MilestoneRow): string {
  if (row.reached) {
    if (row.monthsTaken === null) return 'Reached';
    if (row.monthsTaken === 0) return 'Reached in first month';
    return `Took ${row.monthsTaken} ${row.monthsTaken === 1 ? 'month' : 'months'}`;
  }
  if (row.next && row.toGo !== null) return `${pesoWhole(row.toGo)} to go`;
  return 'Locked';
}

const sweeping = ref(false);
const sweepBusy = ref(false);

async function onSweep(sourceId: string, destinationId: string): Promise<void> {
  if (sweepBusy.value) return;
  sweepBusy.value = true;
  try {
    await store.sweepUnderBudget(sourceId, destinationId);
    sweeping.value = false;
  } finally {
    sweepBusy.value = false;
  }
}

onMounted(async () => {
  if (!store.loaded) await store.load();
});
</script>

<template>
  <main class="screen">
    <header class="screen-head">
      <BackButton to="/savings" label="Back to Savings" />
      <h1 class="title">Growth</h1>
    </header>

    <!-- Division 1: Weekly Streak & Monthly Rate -->
    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Consistency</h2>
      </div>

      <div class="ui-card streak-card">
        <div class="card-head">
          <span class="card-title">Saving streak</span>
          <span class="streak-count amount">{{ streakLabel }}</span>
        </div>
        <div v-if="store.streakWeekBars.length > 0" class="bars" :class="{ revealed }">
          <div
            v-for="(w, i) in store.streakWeekBars"
            :key="w.week"
            class="bar"
            :class="{ current: w.current, swept: w.swept }"
            :style="{ '--stagger': `${i * 35}ms` }"
            :title="`${w.week} · ${pesoWhole(w.sNet)} saved${w.swept ? ' · swept ×2' : ''}`"
          >
            <span v-if="w.swept" class="bar-badge mono">×2</span>
          </div>
        </div>
        <p v-else class="empty">No saving week yet — move any amount into savings to start one.</p>
        <p class="card-note">a week counts when you add to savings — not when you open the app</p>
      </div>

      <div class="ui-card rate-card">
        <div class="rate-text">
          <span class="card-title">Savings rate · {{ monthName(store.liveMonth) }}</span>
          <span class="card-sub">{{ rateLine }}</span>
        </div>
        <span v-if="store.savingsRateInfo" class="level" :class="store.savingsRateInfo.level.toLowerCase()">
          {{ store.savingsRateInfo.level.toUpperCase() }}
        </span>
        <span v-else class="level none mono">—</span>
      </div>
    </section>

    <!-- Division 2: Under-Budget Sweep Offer -->
    <section v-if="store.underBudgetSweep" class="sweep-card">
      <div class="sweep-text">
        <strong>
          {{ monthName(store.underBudgetSweep.month) }} ended
          {{ pesoWhole(store.underBudgetSweep.leftover) }} under budget.
        </strong>
        <span class="sweep-sub">Sweep counts ×2 toward streak</span>
      </div>
      <button type="button" class="sweep-btn" @click="sweeping = true">Sweep it</button>
    </section>

    <!-- Division 3: Milestones -->
    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Milestones</h2>
      </div>
      <div class="ui-card-flush">
        <ul class="milestones ui-divider-list">
          <li
            v-for="row in store.milestoneRows"
            :key="row.amount"
            class="milestone"
            :class="{ reached: row.reached, next: row.next, locked: !row.reached && !row.next }"
          >
            <span class="milestone-name amount">
              {{ milestoneLabel(row.amount) }}
              <span v-if="row.reached" class="check" aria-hidden="true">✓</span>
            </span>
            <span class="milestone-meta">{{ milestoneMeta(row) }}</span>
          </li>
        </ul>
      </div>
    </section>

    <Transition name="sheet">
      <SweepSheet
        v-if="sweeping && store.underBudgetSweep"
        :offer="store.underBudgetSweep"
        :busy="sweepBusy"
        @confirm="onSweep"
        @close="sweeping = false"
      />
    </Transition>
  </main>
</template>

<style scoped>
.screen {
  max-width: 480px;
  margin: 0 auto;
  padding: 12px 16px calc(108px + var(--safe-bottom));
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}

.streak-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.card-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

.card-title {
  font-size: var(--text-md);
  font-weight: 700;
}

.card-sub {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.card-note {
  margin: 0;
  padding-top: 8px;
  border-top: 1px solid var(--divider-subtle);
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.streak-count {
  font-size: var(--text-lg);
  font-weight: 800;
  color: var(--color-accentText);
}

.bars {
  display: flex;
  gap: 6px;
}

.bar {
  position: relative;
  flex: 1;
  max-width: 44px;
  height: 30px;
  border-radius: 8px;
  background: var(--color-accent);
  transform: scaleY(0);
  transform-origin: bottom;
  transition: transform var(--dur-reveal) var(--ease-standard) var(--stagger, 0ms);
}

.bars.revealed .bar {
  transform: scaleY(1);
}

.bar.current {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.bar-badge {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--text-xs);
  font-weight: 800;
  color: var(--color-onAccent);
}

.empty {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.rate-card {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.rate-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.level {
  flex: none;
  padding: 6px 14px;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 800;
  color: var(--color-onAccent);
}

.level.gold {
  background: var(--color-accent);
}

.level.silver {
  background: var(--surface-subtle);
  color: var(--color-text);
}

.level.bronze {
  background: var(--surface-subtle);
  color: var(--color-textDim);
}

.level.none {
  background: transparent;
  color: var(--color-textDim);
}

.milestone {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 13px 0;
  font-size: var(--text-base);
}

.milestone-name {
  font-size: var(--text-md);
}

.milestone.next .milestone-meta {
  color: var(--color-accentText);
  font-weight: 700;
}

.milestone.locked {
  color: var(--color-textDim);
  opacity: 0.72;
}

.milestone-meta {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.check {
  color: var(--color-success);
  margin-left: 4px;
}

.sweep-card {
  border-radius: 18px;
  background: var(--surface-accent-tint);
  padding: 15px 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.sweep-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--text-sm);
  line-height: 1.45;
  min-width: 0;
}

.sweep-sub {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.sweep-btn {
  flex: none;
  min-height: 42px;
  padding: 0 16px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-sm);
  font-weight: 700;
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .bars .bar {
    transform: scaleY(1);
    transition: none;
  }
}
</style>
