<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { MonthDayCell } from '../domain/calendar';
import {
  formatMonthDayLong,
  formatMonthLong,
  formatMonthShort,
  formatShortDate,
  formatWeekdayShort,
  WEEKDAYS,
} from '../utils/dateFormat';
import { formatPesoRaw } from '../utils/money';
import CategoryIcon from './CategoryIcon.vue';

const props = withDefaults(
  defineProps<{
    month: string;
    today: string;
    cells: MonthDayCell[];
    dueDates?: string[];
    selectedDate: string | null;
    entryCounts?: Map<string, number>;
    activeMonths?: Set<string>;
  }>(),
  {
    dueDates: () => [],
    entryCounts: () => new Map(),
    activeMonths: () => new Set(),
  },
);

const emit = defineEmits<{
  select: [date: string];
  preview: [date: string];
  'whole-month': [];
  'set-month': [ym: string];
}>();

type PickerView = 'days' | 'months' | 'years';

const view = ref<PickerView>('days');
const pickerYear = ref(Number(props.month.slice(0, 4)));
const yearPageStart = ref(Math.floor(pickerYear.value / 12) * 12);

watch(
  () => props.month,
  (ym) => {
    const y = Number(ym.slice(0, 4));
    pickerYear.value = y;
    if (y < yearPageStart.value || y > yearPageStart.value + 11) {
      yearPageStart.value = Math.floor(y / 12) * 12;
    }
  },
);

const currentMonthKey = computed(() => props.today.slice(0, 7));
const currentYear = computed(() => Number(props.today.slice(0, 4)));
const activeYear = computed(() => Number(props.month.slice(0, 4)));
const activeMonthNum = computed(() => Number(props.month.slice(5, 7)));

const monthName = computed(() => formatMonthLong(props.month));
const currentMonthShortLabel = computed(() => formatMonthShort(currentMonthKey.value));

const dues = computed(() => new Set(props.dueDates));

const selectedLabel = computed(() =>
  props.selectedDate === null ? null : formatShortDate(props.selectedDate),
);

const cellsView = computed(() =>
  props.cells.map((cell) => {
    if (cell.date === null) return { ...cell, ariaLabel: '' };
    const day = formatMonthDayLong(cell.date);
    const spend = cell.spend === 0 ? 'no spend' : `${formatPesoRaw(cell.spend)} spent`;
    return { ...cell, ariaLabel: `${day}, ${spend}` };
  }),
);

const activeReadoutCell = computed(() => {
  const target =
    (props.selectedDate !== null &&
      cellsView.value.find((c) => c.date === props.selectedDate)) ||
    cellsView.value.find((c) => c.isToday) ||
    cellsView.value.find((c) => c.date !== null) ||
    null;

  if (!target || target.date === null) return null;
  const count = props.entryCounts.get(target.date) ?? 0;
  const spendText =
    target.spend > 0
      ? count > 0
        ? `${formatPesoRaw(target.spend)} · ${count} ${count === 1 ? 'entry' : 'entries'}`
        : `${formatPesoRaw(target.spend)} spent`
      : 'No spend';

  return {
    label: `${formatWeekdayShort(target.date)}, ${formatShortDate(target.date)}`,
    spendText,
    level: target.level,
  };
});

const monthTiles = computed(() =>
  Array.from({ length: 12 }, (_, idx) => {
    const mNum = idx + 1;
    const ym = `${pickerYear.value}-${String(mNum).padStart(2, '0')}`;
    return {
      ym,
      label: formatMonthShort(ym),
      selected: pickerYear.value === activeYear.value && mNum === activeMonthNum.value,
      current: ym === currentMonthKey.value,
      hasData: props.activeMonths.has(ym),
    };
  }),
);

const yearTiles = computed(() =>
  Array.from({ length: 12 }, (_, idx) => {
    const year = yearPageStart.value + idx;
    return {
      year,
      selected: year === pickerYear.value,
      current: year === currentYear.value,
    };
  }),
);

function openMonthsView(): void {
  pickerYear.value = activeYear.value;
  view.value = 'months';
}

function openYearsView(): void {
  yearPageStart.value = Math.floor(pickerYear.value / 12) * 12;
  view.value = 'years';
}

function stepPickerYear(delta: number): void {
  pickerYear.value += delta;
}

function stepDecade(delta: number): void {
  yearPageStart.value += delta;
}

function pickMonth(ym: string): void {
  emit('set-month', ym);
  view.value = 'days';
}

function pickYear(year: number): void {
  pickerYear.value = year;
  view.value = 'months';
}

function jumpToToday(): void {
  if (props.month !== currentMonthKey.value) {
    emit('set-month', currentMonthKey.value);
  }
  emit('preview', props.today);
  view.value = 'days';
}

let scrubbing = false;
let dragged = false;
let captured = false;
let suppressClick = false;
let lastScrubDate: string | null = null;

function dateFromTarget(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  return target.closest('[data-date]')?.getAttribute('data-date') ?? null;
}

function dateFromPoint(clientX: number, clientY: number): string | null {
  if (typeof document.elementFromPoint !== 'function') return null;
  const el = document.elementFromPoint(clientX, clientY);
  return el?.closest?.('[data-date]')?.getAttribute('data-date') ?? null;
}

function onGridPointerDown(e: PointerEvent): void {
  scrubbing = true;
  dragged = false;
  captured = false;
  suppressClick = false;
  lastScrubDate = dateFromTarget(e.target);
}

function onGridPointerMove(e: PointerEvent): void {
  if (!scrubbing) return;
  const date = dateFromPoint(e.clientX, e.clientY);
  if (date === null || date === lastScrubDate) return;
  if (!captured) {
    captured = true;
    (e.currentTarget as Element | null)?.setPointerCapture?.(e.pointerId);
  }
  dragged = true;
  lastScrubDate = date;
  emit('preview', date);
}

function onGridPointerUp(e: PointerEvent): void {
  if (captured) {
    (e.currentTarget as Element | null)?.releasePointerCapture?.(e.pointerId);
  }
  if (dragged) {
    suppressClick = true;
  }
  scrubbing = false;
  dragged = false;
  captured = false;
  lastScrubDate = null;
}

function onCellClick(date: string): void {
  if (suppressClick) {
    suppressClick = false;
    return;
  }
  emit('select', date);
}
</script>

<template>
  <div class="banner" @pointerdown.stop @contextmenu.prevent>
    <template v-if="view === 'days'">
      <div class="drill-head">
        <button
          type="button"
          class="drill-trigger"
          aria-label="Choose month and year"
          @click="openMonthsView"
        >
          <span>{{ monthName }}</span>
          <span class="drill-year mono">{{ activeYear }}</span>
          <CategoryIcon name="chevron-down" :size="14" :stroke-width="2.2" />
        </button>

        <button type="button" class="today-btn" @click="jumpToToday">Today</button>
      </div>

      <div v-if="activeReadoutCell" class="readout" aria-live="polite">
        <div class="readout-left">
          <span :class="['readout-dot', `dot-${activeReadoutCell.level}`]" aria-hidden="true"></span>
          <span class="readout-date">{{ activeReadoutCell.label }}</span>
        </div>
        <span :class="['readout-spend', 'mono', { over: activeReadoutCell.level === 'over' }]">
          {{ activeReadoutCell.spendText }}
        </span>
      </div>

      <div class="weekdays">
        <span v-for="(w, i) in WEEKDAYS" :key="i" :class="['weekday', 'mono', { weekend: i >= 5 }]">{{ w }}</span>
      </div>

      <div
        class="grid"
        @pointerdown="onGridPointerDown"
        @pointermove="onGridPointerMove"
        @pointerup="onGridPointerUp"
        @pointercancel="onGridPointerUp"
      >
        <template v-for="(cell, i) in cellsView" :key="cell.date ?? `blank-${i}`">
          <span v-if="cell.date === null" class="blank"></span>
          <button
            v-else
            type="button"
            :data-date="cell.date"
            :class="[
              'cell',
              `level-${cell.level}`,
              { today: cell.isToday, future: cell.isFuture, selected: cell.date === selectedDate },
            ]"
            :aria-label="cell.ariaLabel"
            :aria-pressed="cell.date === selectedDate"
            @click="onCellClick(cell.date!)"
          >
            <span v-if="dues.has(cell.date)" class="due-dot" aria-hidden="true"></span>
            <span class="day mono">{{ cell.day }}</span>
            <span v-if="cell.isToday" class="today-dot" aria-hidden="true"></span>
          </button>
        </template>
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
    </template>

    <template v-else-if="view === 'months'">
      <div class="picker-head">
        <button
          type="button"
          class="step-btn"
          aria-label="Previous year"
          @click="stepPickerYear(-1)"
        >
          <CategoryIcon name="chevron-left" :size="16" :stroke-width="2.2" />
        </button>

        <button
          type="button"
          class="year-pill mono"
          aria-label="Choose year"
          @click="openYearsView"
        >
          <span>{{ pickerYear }}</span>
          <CategoryIcon name="chevron-down" :size="14" :stroke-width="2.2" />
        </button>

        <button
          type="button"
          class="step-btn"
          aria-label="Next year"
          @click="stepPickerYear(1)"
        >
          <CategoryIcon name="chevron-right" :size="16" :stroke-width="2.2" />
        </button>
      </div>

      <div class="picker-grid">
        <button
          v-for="tile in monthTiles"
          :key="tile.ym"
          type="button"
          :class="['picker-tile', { selected: tile.selected, current: tile.current }]"
          @click="pickMonth(tile.ym)"
        >
          <span>{{ tile.label }}</span>
          <span
            v-if="tile.hasData"
            class="tile-dot"
            aria-hidden="true"
          ></span>
        </button>
      </div>

      <div class="picker-foot">
        <button type="button" class="foot-back" @click="view = 'days'">Back to days</button>
        <button type="button" class="today-btn" @click="jumpToToday">
          Jump to {{ currentMonthShortLabel }} {{ currentYear }}
        </button>
      </div>
    </template>

    <template v-else>
      <div class="picker-head">
        <button
          type="button"
          class="step-btn"
          aria-label="Previous years"
          @click="stepDecade(-12)"
        >
          <CategoryIcon name="chevron-left" :size="16" :stroke-width="2.2" />
        </button>

        <span class="range-label mono">{{ yearPageStart }} – {{ yearPageStart + 11 }}</span>

        <button
          type="button"
          class="step-btn"
          aria-label="Next years"
          @click="stepDecade(12)"
        >
          <CategoryIcon name="chevron-right" :size="16" :stroke-width="2.2" />
        </button>
      </div>

      <div class="picker-grid">
        <button
          v-for="tile in yearTiles"
          :key="tile.year"
          type="button"
          :class="['picker-tile', 'mono', { selected: tile.selected, current: tile.current }]"
          @click="pickYear(tile.year)"
        >
          <span>{{ tile.year }}</span>
        </button>
      </div>

      <div class="picker-foot">
        <button type="button" class="foot-back" @click="view = 'months'">Back to months</button>
        <button type="button" class="today-btn" @click="jumpToToday">
          This year ({{ currentYear }})
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.banner {
  --heat-light: rgba(30, 58, 110, 0.1);
  --heat-heavy: rgba(30, 58, 110, 0.24);
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 30;
  border-radius: 20px;
  background: var(--surface-card);
  border: 1px solid var(--color-elevatedBorder);
  padding: 14px;
  box-shadow: var(--shadow-float);
  transform-origin: top center;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

:global(:root[data-theme='dark']) .banner {
  --heat-light: rgba(127, 163, 224, 0.16);
  --heat-heavy: rgba(127, 163, 224, 0.36);
}

.drill-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.drill-trigger {
  min-height: 36px;
  min-width: 0;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard);
}

.drill-trigger:active {
  transform: scale(0.96);
}

.drill-year {
  color: var(--color-primary);
}

.today-btn {
  min-height: 36px;
  min-width: 0;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  color: var(--color-primary);
  font-size: var(--text-xs);
  font-weight: 700;
}

.today-btn:active {
  opacity: 0.7;
}

.readout {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  margin-bottom: 12px;
  border-radius: 12px;
  background: var(--surface-subtle);
  border: 1px solid var(--divider-subtle);
}

.readout-left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.readout-dot {
  width: 9px;
  height: 9px;
  border-radius: 3px;
  flex: none;
  background: var(--color-textDim);
}

.dot-light {
  background: var(--color-chartMuted);
}

.dot-heavy {
  background: var(--color-primary);
}

.dot-over {
  background: var(--color-accent);
}

.readout-date {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-text);
  white-space: nowrap;
}

.readout-spend {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-textDim);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.readout-spend.over {
  color: var(--color-accentText);
  font-weight: 700;
}

.weekdays,
.grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 5px;
}

.weekdays {
  margin-bottom: 6px;
}

.grid {
  touch-action: pan-y;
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
  height: 40px;
}

.cell {
  position: relative;
  min-width: 0;
  min-height: 40px;
  height: 40px;
  padding: 0;
  border-radius: 11px;
  background: var(--surface-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard),
    box-shadow var(--dur-press) var(--ease-standard);
}

.cell:active {
  transform: scale(0.95);
}

.cell.level-light {
  background: var(--heat-light);
}

.cell.level-heavy {
  background: var(--heat-heavy);
}

.cell.level-over {
  background: var(--surface-accent-tint);
}

.cell.future:not(.selected) {
  opacity: 0.58;
}

.cell.today.level-none {
  background: var(--color-primary);
}

.cell.today:not(.level-none):not(.selected) {
  box-shadow: inset 0 0 0 1.5px var(--color-primary);
}

.cell.selected {
  box-shadow: inset 0 0 0 2px var(--color-accent);
}

.day {
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1;
  color: var(--color-text);
}

.cell.future .day {
  color: var(--color-textDim);
}

.cell.level-heavy .day,
.cell.level-over .day,
.cell.selected .day,
.cell.today .day {
  font-weight: 700;
}

.cell.today.level-none .day {
  color: var(--color-onPrimary);
}

.due-dot {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--color-accent);
}

.today-dot {
  position: absolute;
  bottom: 4px;
  left: 50%;
  transform: translateX(-50%);
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--color-primary);
}

.cell.today.level-none .today-dot {
  background: var(--color-onPrimary);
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
  transition: transform var(--dur-press) var(--ease-standard);
}

.action:active:not(:disabled) {
  transform: scale(0.97);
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

.picker-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}

.step-btn {
  min-width: 38px;
  min-height: 38px;
  border-radius: 50%;
  background: var(--surface-subtle);
  color: var(--color-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.step-btn:active {
  transform: scale(0.94);
}

.year-pill {
  min-height: 38px;
  min-width: 0;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  background: var(--heat-light);
  color: var(--color-primary);
  font-size: var(--text-base);
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.range-label {
  font-size: var(--text-base);
  font-weight: 800;
  color: var(--color-text);
}

.picker-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.picker-tile {
  position: relative;
  min-width: 0;
  min-height: 46px;
  border-radius: 12px;
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 700;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard);
}

.picker-tile:active {
  transform: scale(0.96);
}

.picker-tile.current:not(.selected) {
  color: var(--color-primary);
  box-shadow: inset 0 0 0 1.5px var(--color-primary);
}

.picker-tile.selected {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.tile-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--color-primary);
  opacity: 0.85;
}

.picker-tile.selected .tile-dot {
  background: var(--color-onPrimary);
}

.picker-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--divider-subtle);
}

.foot-back {
  min-height: 36px;
  min-width: 0;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-xs);
  font-weight: 700;
}

@media (prefers-reduced-motion: reduce) {
  .drill-trigger:active,
  .cell:active,
  .action:active,
  .step-btn:active,
  .picker-tile:active {
    transform: none;
  }
}
</style>
