<script setup lang="ts">
import { computed } from 'vue';
import { INCOME_SHARE_LIMIT, UTILIZATION_LIMIT, hasFailingCheck } from '../domain/credit';
import type { CardHealth } from '../domain/credit';

const props = defineProps<{ card: CardHealth; monthLabel: string }>();

function pesoWhole(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  const abs = Math.abs(centavos);
  const opts =
    abs % 100 === 0
      ? { maximumFractionDigits: 0 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return `${sign}₱ ${(abs / 100).toLocaleString('en-PH', opts)}`;
}

function pctText(value: number | null): string {
  if (value === null) return '—';
  return `${value.toFixed(Math.abs(value) % 1 === 0 ? 0 : 1)}%`;
}

const previousMonthLabel = computed(() => {
  const [y, m] = props.card.previousMonth.split('-').map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString('en-PH', { month: 'long' });
});

const utilScale = computed(() =>
  props.card.utilization === null ? 0 : Math.min(Math.max(props.card.utilization, 0), 100) / 100,
);

const limitText = computed(() =>
  props.card.creditLimit === null ? 'no limit set' : `of ${pesoWhole(props.card.creditLimit)}`,
);

const pointsText = computed(() => {
  const p = props.card.points;
  return p === null ? '—' : `${p.toLocaleString('en-PH')} pts`;
});

const pointsRateText = computed(() =>
  props.card.pointsRate === null ? null : `1 pt / ${pesoWhole(props.card.pointsRate)}`,
);

const MARK = { ok: '✓', bad: '✕', unknown: '·' } as const;
</script>

<template>
  <section class="card-health ui-group" :class="{ unhealthy: hasFailingCheck(card) }">
    <div class="ui-group-head">
      <h2 class="card-name">
        {{ card.account.name }} <span class="card-kind">· Credit card</span>
      </h2>
    </div>

    <!-- Division 1: Owed Balance Hero -->
    <div class="hero">
      <div class="hero-owed">
        <span class="hero-label">{{ card.owed < 0 ? 'In credit' : 'Current balance owed' }}</span>
        <span class="hero-amount amount">{{ pesoWhole(Math.abs(card.owed)) }}</span>
      </div>
      <span v-if="card.healthy" class="badge good">CARD HEALTHY</span>
      <span
        v-else-if="card.checks.utilization === 'unknown' || card.checks.incomeShare === 'unknown'"
        class="badge unknown"
      >
        NEEDS DATA
      </span>
      <span v-else class="badge bad">NEEDS ATTENTION</span>
    </div>

    <!-- Division 2: Three Health Checks -->
    <div class="ui-card-flush checks-card ui-divider-list">
      <div class="check" :class="card.checks.utilization">
        <div class="check-head">
          <span class="check-title">
            <span class="mark" aria-hidden="true">{{ MARK[card.checks.utilization] }}</span>
            Credit utilization
          </span>
          <span class="check-value mono">{{ pctText(card.utilization) }} {{ limitText }}</span>
        </div>
        <div class="track">
          <div class="fill" :style="{ transform: `scaleX(${utilScale})` }"></div>
          <i class="limit-mark" :style="{ left: `${UTILIZATION_LIMIT}%` }"></i>
        </div>
        <div class="check-note">Healthy below {{ UTILIZATION_LIMIT }}% of limit</div>
      </div>

      <div class="check row" :class="card.checks.incomeShare">
        <span class="check-title">
          <span class="mark" aria-hidden="true">{{ MARK[card.checks.incomeShare] }}</span>
          Card spend vs income
        </span>
        <span class="check-value mono">
          {{ pctText(card.incomeShare) }}
          <template v-if="card.incomeShare !== null">(≤{{ INCOME_SHARE_LIMIT }}%)</template>
          <template v-else>no income in {{ monthLabel }}</template>
        </span>
      </div>

      <div class="check row" :class="card.checks.paidInFull">
        <span class="check-title">
          <span class="mark" aria-hidden="true">{{ MARK[card.checks.paidInFull] }}</span>
          {{ previousMonthLabel }} statement {{ card.paidInFull ? 'paid in full' : 'not cleared' }}
        </span>
        <span class="check-value mono">
          {{ pesoWhole(card.previousStatement) }}<template v-if="!card.paidInFull"> · paid {{ pesoWhole(card.payments) }}</template>
        </span>
      </div>
    </div>

    <!-- Division 3: Rewards & Guidance -->
    <div class="points ui-card">
      <span class="points-label">Points earned in {{ monthLabel }}</span>
      <span class="points-value amount">
        {{ pointsText }}
        <span v-if="pointsRateText" class="points-rate">{{ pointsRateText }}</span>
      </span>
    </div>

    <p v-if="card.estimatedInterest !== null" class="warning">
      Carrying {{ pesoWhole(card.owed) }} costs about {{ pesoWhole(card.estimatedInterest) }} in
      interest this month, which beats the points you earn. Clear the statement to keep rewards.
    </p>

    <p class="footnote">
      Bill payments count as transfers, so they do not double-count your spending · Statement snapshots on
      {{ card.account.statement_day === null ? 'the last day of the month' : `day ${card.account.statement_day}` }}
    </p>
  </section>
</template>

<style scoped>
.card-health {
  gap: 12px;
}

.card-name {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 800;
}

.card-kind {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}

.hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-radius: 20px;
  background: var(--hero-bg);
  border: var(--hero-border);
  padding: 16px 18px;
}

.card-health.unhealthy .checks-card {
  border: 1.5px solid var(--color-danger);
}

.hero-owed {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.hero-label {
  font-size: var(--text-xs);
  font-weight: 600;
  color: #93A1B8;
}

.hero-amount {
  font-size: 26px;
  font-weight: 800;
  color: #F8FAFC;
}

.badge {
  flex: none;
  padding: 6px 12px;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 800;
  letter-spacing: 0.02em;
  color: #FFFFFF;
}

.badge.good {
  background: var(--color-success);
}

.badge.bad {
  background: var(--color-danger);
}

.badge.unknown {
  background: rgba(255, 255, 255, 0.12);
  color: #DCE4F2;
}

.check {
  padding: 13px 0;
  font-size: var(--text-sm);
}

.check.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.check-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.check-title {
  font-weight: 600;
  color: var(--color-text);
}

.check-value {
  font-size: var(--text-sm);
  font-weight: 700;
  text-align: right;
}

.mark {
  font-weight: 800;
  margin-right: 4px;
  color: var(--color-success);
}

.check.bad .mark {
  color: var(--color-danger);
}

.check.unknown .mark {
  color: var(--color-textDim);
}

.track {
  position: relative;
  height: 8px;
  border-radius: 999px;
  background: var(--surface-subtle);
  margin-top: 8px;
  overflow: hidden;
}

.fill {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: var(--color-success);
  transform-origin: left center;
  transition:
    transform var(--dur-reveal) var(--ease-standard),
    background-color var(--dur-move) var(--ease-standard);
}

.check.bad .fill {
  background: var(--color-danger);
}

.limit-mark {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--color-text);
}

.check-note {
  margin-top: 4px;
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.points {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 16px;
}

.points-label {
  font-size: var(--text-base);
  font-weight: 600;
}

.points-value {
  font-size: var(--text-md);
  font-weight: 800;
  color: var(--color-accentText);
}

.points-rate {
  font-family: 'Libre Franklin', system-ui, sans-serif;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-textDim);
  margin-left: 4px;
}

.warning {
  margin: 0;
  border-radius: 14px;
  background: var(--surface-danger-tint);
  border: 1px solid var(--color-danger);
  padding: 12px 14px;
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--color-danger);
}

.footnote {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.5;
  color: var(--color-textDim);
}

@media (prefers-reduced-motion: reduce) {
  .fill {
    transition-property: background-color !important;
    transition-duration: 120ms !important;
  }
}
</style>
