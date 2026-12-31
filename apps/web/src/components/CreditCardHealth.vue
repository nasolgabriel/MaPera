<script setup lang="ts">
import { computed } from 'vue';
import { INCOME_SHARE_LIMIT, UTILIZATION_LIMIT, hasFailingCheck } from '../domain/credit';
import type { CardHealth } from '../domain/credit';
import { essenceInk } from '../theme/essence';
import { formatMonthShort, formatShortDate } from '../utils/dateFormat';
import { formatPesoCompact, formatPesoCurrency } from '../utils/money';

const props = defineProps<{ card: CardHealth; monthLabel: string }>();
const emit = defineEmits<{ pay: [] }>();

function pctText(value: number | null): string {
  if (value === null) return '—';
  const clamped = Math.max(0, value);
  return `${clamped.toFixed(Math.abs(clamped) % 1 === 0 ? 0 : 1)}%`;
}

const isUnhealthy = computed(() => hasFailingCheck(props.card));
const previousMonthShort = computed(() => formatMonthShort(props.card.previousMonth));

const cutoffLabel = computed(() =>
  props.card.account.statement_day === null
    ? 'Cutoff end of month'
    : `Cutoff day ${props.card.account.statement_day}`,
);

const dueDayLabel = computed(() =>
  props.card.account.due_day === null
    ? 'Due end of month'
    : `Due day ${props.card.account.due_day}`,
);

const statusBadge = computed<{ label: string; tone: 'good' | 'bad' | 'pending' | 'unknown' }>(() => {
  const c = props.card;
  if (c.checks.paidInFull === 'bad') {
    return { label: 'OVERDUE', tone: 'bad' };
  }
  if (hasFailingCheck(c)) {
    return { label: 'NEEDS ATTENTION', tone: 'bad' };
  }
  if (c.checks.paidInFull === 'pending') {
    return { label: `DUE ${formatShortDate(c.dueDate).toUpperCase()}`, tone: 'pending' };
  }
  if (c.owed < 0) {
    return { label: 'IN CREDIT', tone: 'good' };
  }
  if (Object.values(c.checks).some((s) => s === 'unknown')) {
    return { label: 'NEEDS DATA', tone: 'unknown' };
  }
  return { label: 'CARD HEALTHY', tone: 'good' };
});

const paymentTone = computed<'ok' | 'pending' | 'bad'>(() => {
  if (props.card.checks.paidInFull === 'bad') return 'bad';
  if (props.card.checks.paidInFull === 'pending') return 'pending';
  return 'ok';
});

const paymentPct = computed(() => {
  if (props.card.previousStatement <= 0) return 100;
  return Math.min(
    100,
    Math.max(0, Math.round((props.card.payments / props.card.previousStatement) * 100)),
  );
});

const paymentStatusText = computed(() => {
  const c = props.card;
  if (c.previousStatement <= 0) {
    return c.payments > 0 ? 'Cleared ✓' : 'No balance due';
  }
  if (c.paidInFull) return 'Cleared ✓';
  if (c.checks.paidInFull === 'pending') {
    return `${formatPesoCompact(c.remainingStatement)} left · due ${formatShortDate(c.dueDate)}`;
  }
  return `Overdue · ${formatPesoCompact(c.remainingStatement)} left`;
});

const utilDisplay = computed(() =>
  props.card.utilization === null ? '—' : pctText(Math.max(0, props.card.utilization)),
);

const utilScale = computed(() =>
  props.card.utilization === null
    ? 0
    : Math.min(Math.max(props.card.utilization, 0), 100) / 100,
);

const limitText = computed(() =>
  props.card.creditLimit === null
    ? 'No limit set'
    : `of ${formatPesoCompact(props.card.creditLimit)}`,
);

const incomeShareText = computed(() =>
  props.card.incomeShare === null ? '—' : pctText(props.card.incomeShare),
);

const incomeShareSub = computed(() =>
  props.card.incomeShare === null
    ? `No income in ${props.monthLabel}`
    : `Healthy ≤ ${INCOME_SHARE_LIMIT}%`,
);

const rewardText = computed(() => {
  const r = props.card.reward;
  if (r === null) return 'No rewards set';
  if (r.kind === 'cashback') {
    return `${formatPesoCurrency(r.earned)} cashback`;
  }
  return `${r.earned.toLocaleString('en-PH')} ${r.unitLabel}`;
});

const payButtonStyle = computed(() => ({
  background: props.card.account.essence_color,
  color: essenceInk(props.card.account.essence_color),
}));
</script>

<template>
  <section class="card-health ui-card" :class="{ unhealthy: isUnhealthy }">
    <header class="panel-head">
      <div class="head-lead">
        <span
          class="essence-dot"
          :style="{ background: card.account.essence_color }"
          aria-hidden="true"
        />
        <div class="head-copy">
          <h2 class="card-name">{{ card.account.name }}</h2>
          <div class="card-cycle">{{ cutoffLabel }} · {{ dueDayLabel }}</div>
        </div>
      </div>
      <span class="status-pill" :class="statusBadge.tone">{{ statusBadge.label }}</span>
    </header>

    <div class="statement-block">
      <div class="statement-top">
        <span class="statement-label">{{ previousMonthShort }} statement</span>
        <span class="statement-status" :class="paymentTone">{{ paymentStatusText }}</span>
      </div>
      <div class="progress-track">
        <div
          class="progress-fill"
          :class="paymentTone"
          :style="{ width: `${paymentPct}%` }"
        />
      </div>
      <div class="statement-sub">
        <span class="mono">{{ formatPesoCompact(card.payments) }} paid in cycle</span>
        <span class="mono">of {{ formatPesoCompact(Math.max(0, card.previousStatement)) }}</span>
      </div>
    </div>

    <div class="metrics-grid">
      <div class="metric-tile">
        <span class="metric-label">Limit used</span>
        <span class="metric-value amount">{{ utilDisplay }}</span>
        <div class="util-track">
          <div
            class="util-fill"
            :class="{ bad: card.checks.utilization === 'bad' }"
            :style="{ transform: `scaleX(${utilScale})` }"
          />
          <i class="limit-mark" :style="{ left: `${UTILIZATION_LIMIT}%` }" aria-hidden="true" />
        </div>
        <span class="metric-sub">{{ limitText }}</span>
      </div>

      <div class="metric-tile">
        <span class="metric-label">Spend vs income</span>
        <span
          class="metric-value amount"
          :class="{ bad: card.checks.incomeShare === 'bad' }"
        >
          {{ incomeShareText }}
        </span>
        <span class="metric-sub">{{ incomeShareSub }}</span>
        <div class="reward-line" :class="{ muted: card.reward === null }">
          <span>{{ rewardText }}</span>
          <span v-if="card.reward?.capped" class="cap-cue"> · Cap reached</span>
        </div>
      </div>
    </div>

    <p v-if="card.estimatedInterest !== null" class="warning">
      Carrying {{ formatPesoCompact(card.owed) }} costs about
      <strong class="mono">{{ formatPesoCompact(card.estimatedInterest) }}</strong> in interest
      this month, more than the rewards you earn. Clear the statement to keep your rewards.
    </p>

    <button
      type="button"
      class="pay-cta"
      :style="payButtonStyle"
      @click="emit('pay')"
    >
      Pay {{ card.account.name }}
    </button>
  </section>
</template>

<style scoped>
.card-health {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.card-health.unhealthy {
  border: 1.5px solid var(--color-danger);
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--divider-subtle);
}

.head-lead {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.essence-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  flex: none;
}

.head-copy {
  min-width: 0;
}

.card-name {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 800;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-cycle {
  font-size: var(--text-xs);
  color: var(--color-textDim);
  margin-top: 2px;
}

.status-pill {
  flex: none;
  padding: 5px 10px;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 800;
  letter-spacing: 0.02em;
}

.status-pill.good {
  background: var(--surface-success-tint);
  color: var(--color-success);
}

.status-pill.pending {
  background: var(--surface-accent-tint);
  color: var(--color-accentText);
}

.status-pill.bad {
  background: var(--surface-danger-tint);
  color: var(--color-danger);
}

.status-pill.unknown {
  background: var(--surface-subtle);
  color: var(--color-textDim);
}

.statement-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.statement-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-xs);
}

.statement-label {
  font-weight: 700;
  color: var(--color-text);
}

.statement-status {
  font-weight: 700;
  text-align: right;
}

.statement-status.ok {
  color: var(--color-success);
}

.statement-status.pending {
  color: var(--color-accentText);
}

.statement-status.bad {
  color: var(--color-danger);
}

.progress-track {
  height: 8px;
  border-radius: 999px;
  background: var(--surface-subtle);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: 999px;
  transition:
    width 260ms var(--ease-standard),
    background-color var(--dur-move) var(--ease-standard);
}

.progress-fill.ok {
  background: var(--color-success);
}

.progress-fill.pending {
  background: var(--color-accentText);
}

.progress-fill.bad {
  background: var(--color-danger);
}

.statement-sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.metrics-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.metric-tile {
  border-radius: var(--radius-tile);
  background: var(--surface-subtle);
  padding: 11px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.metric-label {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.metric-value {
  font-size: var(--text-md);
  font-weight: 800;
  color: var(--color-text);
}

.metric-value.bad {
  color: var(--color-danger);
}

.util-track {
  position: relative;
  height: 6px;
  border-radius: 999px;
  background: var(--divider-subtle);
  margin: 2px 0;
  overflow: hidden;
}

.util-fill {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: var(--color-success);
  transform-origin: left center;
  transition:
    transform var(--dur-reveal) var(--ease-standard),
    background-color var(--dur-move) var(--ease-standard);
}

.util-fill.bad {
  background: var(--color-danger);
}

.limit-mark {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--color-text);
}

.metric-sub {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.reward-line {
  margin-top: 2px;
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-primary);
  line-height: 1.3;
}

.reward-line.muted {
  color: var(--color-textDim);
  font-weight: 600;
}

.cap-cue {
  color: var(--color-accentText);
}

.warning {
  margin: 0;
  border-radius: 14px;
  background: var(--surface-danger-tint);
  padding: 10px 12px;
  font-size: var(--text-xs);
  line-height: 1.5;
  color: var(--color-danger);
}

.pay-cta {
  width: 100%;
  min-height: 44px;
  padding: 10px 16px;
  border-radius: var(--radius-pill);
  font-size: var(--text-sm);
  font-weight: 800;
  letter-spacing: -0.01em;
  transition: transform var(--dur-press) var(--ease-standard);
}

.pay-cta:active {
  transform: scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .progress-fill,
  .util-fill {
    transition-property: background-color !important;
    transition-duration: 120ms !important;
  }
  .pay-cta:active {
    transform: none !important;
  }
}
</style>
