<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { daysInMonth, leadingBlanks } from '../domain/calendar';
import { useSheetGuard } from '../composables/useSheetGuard';
import { localTodayISO } from '../utils/dateFormat';

const props = withDefaults(
  defineProps<{
    modelValue: string; // 'YYYY-MM-DD' or ''
    title: string;
    clearable?: boolean;
    todayIso?: string;
  }>(),
  { clearable: false, todayIso: undefined },
);

const emit = defineEmits<{
  'update:modelValue': [value: string];
  close: [];
}>();

useSheetGuard(() => emit('close'));

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const today = computed(() => props.todayIso ?? localTodayISO());

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, day] = value.split('-').map(Number);
  const d = new Date(y!, m! - 1, day!);
  return d.getFullYear() === y && d.getMonth() === m! - 1 && d.getDate() === day;
}

function initialMonth(value: string, fallbackToday: string): string {
  if (isValidIsoDate(value)) return value.slice(0, 7);
  return isValidIsoDate(fallbackToday) ? fallbackToday.slice(0, 7) : localTodayISO().slice(0, 7);
}

const viewMonth = ref(initialMonth(props.modelValue, today.value));

watch(
  () => props.modelValue,
  (val) => {
    if (isValidIsoDate(val)) {
      viewMonth.value = val.slice(0, 7);
    }
  },
);

const monthLabel = computed(() => {
  const [y, m] = viewMonth.value.split('-').map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString('en-PH', {
    month: 'long',
    year: 'numeric',
  });
});

const blanks = computed(() => leadingBlanks(viewMonth.value));

const days = computed(() => {
  const total = daysInMonth(viewMonth.value);
  return Array.from({ length: total }, (_, idx) => {
    const day = idx + 1;
    const date = `${viewMonth.value}-${String(day).padStart(2, '0')}`;
    return { day, date };
  });
});

function shiftMonth(delta: number): void {
  const [y, m] = viewMonth.value.split('-').map(Number);
  const d = new Date(y!, m! - 1 + delta, 1);
  viewMonth.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function dayAriaLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString('en-PH', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function pickDate(iso: string): void {
  emit('update:modelValue', iso);
  emit('close');
}

function pickToday(): void {
  viewMonth.value = today.value.slice(0, 7);
  emit('update:modelValue', today.value);
  emit('close');
}

function clearDate(): void {
  emit('update:modelValue', '');
  emit('close');
}
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel" role="dialog" aria-modal="true" :aria-label="title">
      <h2 class="title">{{ title }}</h2>

      <div class="month-bar">
        <button type="button" class="nav-btn" aria-label="Previous month" @click="shiftMonth(-1)">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <span class="month-label">{{ monthLabel }}</span>
        <button type="button" class="nav-btn" aria-label="Next month" @click="shiftMonth(1)">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>

      <div class="weekdays" aria-hidden="true">
        <span v-for="(w, i) in WEEKDAYS" :key="i" :class="['weekday', 'mono', { weekend: i >= 5 }]">
          {{ w }}
        </span>
      </div>

      <div class="grid">
        <span v-for="b in blanks" :key="`blank-${b}`" class="blank" aria-hidden="true"></span>
        <button
          v-for="cell in days"
          :key="cell.date"
          type="button"
          :class="['day-btn', 'mono', { today: cell.date === today, selected: cell.date === modelValue }]"
          :aria-label="dayAriaLabel(cell.date)"
          :aria-pressed="cell.date === modelValue"
          @click="pickDate(cell.date)"
        >
          {{ cell.day }}
        </button>
      </div>

      <div class="actions">
        <button type="button" class="action secondary" @click="pickToday">Today</button>
        <button v-if="clearable" type="button" class="action clear" @click="clearDate">Clear</button>
        <button type="button" class="action secondary" @click="emit('close')">Cancel</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
  color: var(--color-text);
}

.month-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.nav-btn {
  min-width: 44px;
  min-height: 44px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard);
}

.nav-btn:active {
  transform: scale(0.95);
}

.month-label {
  font-size: var(--text-md);
  font-weight: 700;
  color: var(--color-text);
}

.weekdays,
.grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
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
  min-height: 44px;
}

.day-btn {
  min-width: 0;
  min-height: 44px;
  padding: 0;
  border-radius: 10px;
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard),
    color var(--dur-press) var(--ease-standard),
    border-color var(--dur-press) var(--ease-standard);
}

.day-btn:active {
  transform: scale(0.95);
}

.day-btn.today {
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-weight: 700;
}

.day-btn.selected:not(.today) {
  background: var(--surface-accent-tint);
  border: 2px solid var(--color-accent);
  font-weight: 700;
}

.day-btn.today.selected {
  outline: 2px solid var(--color-accent);
  outline-offset: 1px;
}

.actions {
  display: flex;
  gap: 8px;
  margin-top: 2px;
}

.action {
  flex: 1;
  min-height: 48px;
  border-radius: var(--radius-pill);
  font-size: var(--text-base);
  font-weight: 700;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard);
}

.action:active {
  transform: scale(0.985);
}

.action.secondary {
  background: var(--surface-subtle);
  color: var(--color-text);
}

.action.clear {
  background: transparent;
  border: 1.5px solid var(--color-border);
  color: var(--color-textDim);
}

@media (prefers-reduced-motion: reduce) {
  .nav-btn:active,
  .day-btn:active,
  .action:active {
    transform: none;
  }

  .nav-btn,
  .day-btn,
  .action {
    transition-property: opacity, background-color, color, border-color;
    transition-duration: 120ms;
  }
}
</style>
