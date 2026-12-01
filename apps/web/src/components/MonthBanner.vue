<script setup lang="ts">
import { computed } from 'vue';
import type { MonthDayCell } from '../domain/calendar';

const props = withDefaults(
  defineProps<{
    cells: MonthDayCell[];
    dueDates?: string[];
    selectedDate: string | null;
  }>(),
  { dueDates: () => [] },
);

const emit = defineEmits<{ select: [date: string]; 'whole-month': []; dismiss: [] }>();

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const dues = computed(() => new Set(props.dueDates));

const selectedLabel = computed(() => {
  if (props.selectedDate === null) return null;
  const [y, m, d] = props.selectedDate.split('-').map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
});

function cellLabel(cell: MonthDayCell): string {
  if (cell.date === null) return '';
  const [y, m, d] = cell.date.split('-').map(Number);
  const day = new Date(y!, m! - 1, d!).toLocaleDateString('en-PH', { month: 'long', day: 'numeric' });
  const spend = cell.spend === 0 ? 'no spend' : `₱${(cell.spend / 100).toLocaleString('en-PH')} spent`;
  return `${day} — ${spend}`;
}
</script>

<template>
  <div class="banner" @pointerdown.stop>
    <div class="weekdays">
      <span v-for="(w, i) in WEEKDAYS" :key="i" :class="['weekday', 'mono', { weekend: i >= 5 }]">{{ w }}</span>
    </div>

    <div class="grid">
      <template v-for="(cell, i) in cells" :key="cell.date ?? `blank-${i}`">
        <span v-if="cell.date === null" class="blank"></span>
        <button
          v-else
          type="button"
          :class="['cell', { today: cell.isToday, future: cell.isFuture, selected: cell.date === selectedDate }]"
          :aria-label="cellLabel(cell)"
          :aria-pressed="cell.date === selectedDate"
          @click="emit('select', cell.date!)"
        >
          <span v-if="dues.has(cell.date)" class="due-dot" aria-hidden="true"></span>
          <span class="day mono">{{ cell.day }}</span>
          <span :class="['bar', `level-${cell.level}`]" aria-hidden="true"></span>
        </button>
      </template>
    </div>

    <div class="legend">
      <span class="legend-item"><i class="swatch level-heavy"></i>Heavy</span>
      <span class="legend-item"><i class="swatch level-light"></i>Light</span>
      <span class="legend-item"><i class="swatch level-over"></i>Over cap</span>
      <span class="legend-item"><i class="swatch dot"></i>Due</span>
    </div>

    <div class="actions">
      <button type="button" class="action whole" @click="emit('whole-month')">Whole month</button>
      <button
        type="button"
        class="action show"
        :disabled="selectedDate === null"
        @click="selectedDate && emit('select', selectedDate)"
      >
        {{ selectedLabel ? `Show ${selectedLabel}` : 'Pick a day' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.banner {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  z-index: 30;
  border-radius: 20px;
  background: var(--surface-card);
  border: 1px solid var(--color-elevatedBorder);
  padding: 14px;
  box-shadow: var(--shadow-float);
  animation: banner-drop 260ms var(--ease-spring);
  transform-origin: top center;
}

@keyframes banner-drop {
  from {
    opacity: 0;
    transform: translateY(-8px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.weekdays,
.grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
}

.weekdays {
  margin-bottom: 6px;
}

.weekday {
  text-align: center;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-textDim);
}

.weekday.weekend {
  opacity: 0.7;
}

.blank {
  height: 42px;
}

.cell {
  position: relative;
  min-width: 0;
  min-height: 42px;
  height: 42px;
  padding: 0;
  border-radius: 10px;
  background: var(--surface-subtle);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
}

.cell.today {
  background: var(--color-primary);
}

.cell.selected {
  outline: 2px solid var(--color-accent);
  outline-offset: 1px;
}

.day {
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1;
  color: var(--color-text);
}

.cell.future .day {
  color: var(--color-textDim);
  opacity: 0.75;
}

.cell.today .day {
  color: var(--color-onPrimary);
  font-weight: 700;
}

.bar {
  width: 14px;
  height: 3px;
  border-radius: 2px;
  background: transparent;
}

.level-light {
  background: var(--color-chartMuted);
}

.level-heavy {
  background: var(--color-primary);
}

.level-over {
  background: var(--color-accent);
}

.cell.today .level-heavy {
  background: var(--color-onPrimary);
}

.due-dot {
  position: absolute;
  top: 4px;
  right: 5px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--color-accent);
}

.legend {
  display: flex;
  gap: 12px;
  justify-content: center;
  flex-wrap: wrap;
  margin-top: 12px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.swatch {
  width: 12px;
  height: 3px;
  border-radius: 2px;
  display: block;
}

.swatch.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-accent);
}

.actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--divider-subtle);
}

.action {
  flex: 1;
  min-height: 44px;
  border-radius: var(--radius-pill);
  font-size: var(--text-sm);
  font-weight: 700;
}

.action.whole {
  background: var(--surface-subtle);
  color: var(--color-text);
}

.action.show {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.action.show:disabled {
  opacity: 0.45;
  cursor: default;
}

@media (prefers-reduced-motion: reduce) {
  .banner {
    animation: none;
  }
}
</style>
