<script setup lang="ts">
import { computed } from 'vue';
import { useReveal } from '../composables/useReveal';
import type { DaySpend } from '../domain/calendar';

const props = withDefaults(
  defineProps<{
    days: DaySpend[];
    average: number | null;
    changePct: number | null;
    dayCap: number | null;
    todayDate: string;
    expanded?: boolean;
  }>(),
  { expanded: true },
);

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const revealed = useReveal(() => props.days.length > 0);

const peak = computed(() => Math.max(...props.days.map((d) => d.spend), 1));

const bars = computed(() =>
  props.days.map((d) => ({
    ...d,
    scale: d.spend === 0 ? 0.04 : Math.max(0.1, d.spend / peak.value),
    over: props.dayCap !== null && d.spend > props.dayCap,
    isToday: d.date === props.todayDate,
    weekday: WEEKDAYS[d.weekdayIndex] ?? '',
  })),
);

const overCapDay = computed(() => {
  const overs = bars.value.filter((b) => b.over);
  if (overs.length === 0) return null;
  return overs.reduce((worst, b) => (b.spend > worst.spend ? b : worst));
});

function pesoWhole(centavos: number): string {
  return `₱ ${Math.round(centavos / 100).toLocaleString('en-PH')}`;
}

function amount(centavos: number): string {
  return Math.round(centavos / 100).toLocaleString('en-PH');
}

const changeLabel = computed(() => {
  if (props.changePct === null) return '—';
  const rounded = Math.round(props.changePct);
  if (rounded === 0) return 'Same as last week';
  const arrow = rounded < 0 ? '▼' : '▲';
  return `${arrow} ${Math.abs(rounded)}% vs last week`;
});

const dayLabel = computed(() => {
  const day = overCapDay.value;
  if (day === null) return null;
  const [y, m, d] = day.date.split('-').map(Number);
  const weekday = new Date(y!, m! - 1, d!).toLocaleDateString('en-PH', { weekday: 'short' });
  return `${weekday} over cap · ${pesoWhole(day.spend)}`;
});
</script>

<template>
  <section class="graph ui-card" aria-label="Spending, last 7 days">
    <div class="head">
      <span class="tag">Last 7 days</span>
      <span :class="['change', 'mono', { down: (changePct ?? 0) < 0 }]">{{ changeLabel }}</span>
    </div>

    <div class="bars" :class="{ revealed }">
      <div v-for="(b, i) in bars" :key="b.date" class="col">
        <span class="value mono" :class="{ over: b.over, today: b.isToday }">
          {{ b.spend === 0 ? '' : amount(b.spend) }}
        </span>
        <div class="bar-track">
          <div
            class="bar"
            :class="{ over: b.over, today: b.isToday, zero: b.spend === 0 }"
            :style="{ '--bar-scale': b.scale, '--stagger': `${i * 25}ms` }"
          ></div>
        </div>
        <span class="weekday mono" :class="{ today: b.isToday }">{{ b.weekday }}</span>
      </div>
    </div>

    <div class="foot">
      <span>Daily avg: <strong class="mono">{{ average === null ? '—' : `${pesoWhole(average)}/day` }}</strong></span>
      <span v-if="dayLabel" class="over mono">{{ dayLabel }}</span>
    </div>
  </section>
</template>

<style scoped>
.graph {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tag {
  font-size: var(--text-base);
  font-weight: 700;
  color: var(--color-text);
}

.change {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-accentText);
}

.change.down {
  color: var(--color-success);
}

.bars {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 8px;
  height: 112px;
}

.col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.value {
  min-height: 14px;
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.value.over {
  color: var(--color-accentText);
  font-weight: 700;
}

.value.today {
  color: var(--color-text);
  font-weight: 700;
}

.bar-track {
  flex: 1;
  width: 100%;
  display: flex;
  align-items: flex-end;
}

.bar {
  width: 100%;
  height: 100%;
  background: var(--color-chartMuted);
  border-radius: 6px 6px 3px 3px;
  transform: scaleY(0);
  transform-origin: bottom;
  transition:
    transform var(--dur-reveal) var(--ease-standard) var(--stagger, 0ms),
    background-color var(--dur-move) var(--ease-standard);
}

.bars.revealed .bar {
  transform: scaleY(var(--bar-scale, 0));
}

.bar.zero {
  opacity: 0.4;
}

.bar.today {
  background: var(--color-primary);
}

.bar.over {
  background: var(--color-accent);
}

.weekday {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.weekday.today {
  color: var(--color-text);
  font-weight: 700;
}

.foot {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--divider-subtle);
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.foot strong {
  color: var(--color-text);
}

.foot .over {
  color: var(--color-accentText);
  font-weight: 700;
}

@media (prefers-reduced-motion: reduce) {
  .bar {
    transition-property: background-color !important;
    transition-duration: 120ms !important;
    transition-delay: 0ms !important;
  }
}
</style>
