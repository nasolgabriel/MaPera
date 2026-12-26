<script setup lang="ts">
import { computed } from 'vue';
import type { Category } from '../../db/repositories/types';
import { parsePesoInputToCentavos, splitStarterBudget } from '../../domain/onboarding';
import { formatPesoCompact as formatPeso } from '../../utils/money';
import { applyMoneyInputEvent } from '../../utils/moneyInput';
import CategoryIcon from '../CategoryIcon.vue';
import { QUICK_BUDGET_PESOS } from './types';

const props = defineProps<{
  budgetMode: 'quick' | 'category';
  quickInput: string;
  categoryInputs: Record<string, string>;
  expenseCategories: Category[];
  daysLeft: number;
  safeSpendPerDay: number | null;
  error: string | null;
  saving: boolean;
}>();

const emit = defineEmits<{
  'switch-mode': [mode: 'quick' | 'category'];
  'select-quick': [pesos: number];
  'update:quickInput': [value: string];
  'update:categoryCap': [categoryId: string, value: string];
  save: [];
  skip: [];
}>();

const quickCentavos = computed<number | null>(() => {
  if (props.quickInput.trim() === '') return 0;
  return parsePesoInputToCentavos(props.quickInput);
});

const quickSplit = computed(() => splitStarterBudget(quickCentavos.value ?? 0));
const quickBarActive = computed(() => quickCentavos.value !== null && quickCentavos.value > 0);
const quickTotalMatchesChip = computed(() => {
  if (quickCentavos.value === null) return null;
  return quickCentavos.value % 100 === 0 ? quickCentavos.value / 100 : null;
});

function onQuickBudgetInput(e: Event): void {
  emit('update:quickInput', applyMoneyInputEvent(e, props.quickInput, { allowNegative: false }));
}

function onCategoryCapInput(catId: string, e: Event): void {
  const prev = props.categoryInputs[catId] ?? '';
  emit('update:categoryCap', catId, applyMoneyInputEvent(e, prev, { allowNegative: false }));
}
</script>

<template>
  <section class="step-body step-enter">
    <div class="step-top">
      <div>
        <h1 class="heading-lg">Set a monthly budget</h1>
        <p class="step-blurb">
          This powers your Budget donut and daily safe-spend guide. Optional. Skip this if you want to track first.
        </p>
      </div>

      <div class="mode-toggle" role="tablist" aria-label="Budget setup mode">
        <button
          type="button"
          role="tab"
          class="mode-btn"
          :class="{ active: budgetMode === 'quick' }"
          :aria-selected="budgetMode === 'quick'"
          @click="$emit('switch-mode', 'quick')"
        >
          Quick total
        </button>
        <button
          type="button"
          role="tab"
          class="mode-btn"
          :class="{ active: budgetMode === 'category' }"
          :aria-selected="budgetMode === 'category'"
          @click="$emit('switch-mode', 'category')"
        >
          By category
        </button>
      </div>

      <div v-if="budgetMode === 'quick'" class="ui-card quick-card">
        <div class="quick-chips">
          <button
            v-for="val in QUICK_BUDGET_PESOS"
            :key="val"
            type="button"
            class="quick-chip mono"
            :class="{ active: quickTotalMatchesChip === val }"
            @click="$emit('select-quick', val)"
          >
            ₱{{ val / 1000 }}k
          </button>
        </div>

        <label class="quick-input-wrap">
          <span class="quick-peso mono">₱</span>
          <input
            type="text"
            inputmode="decimal"
            class="quick-input mono"
            :value="quickInput"
            placeholder="0"
            aria-label="Monthly budget total"
            @input="onQuickBudgetInput"
          />
        </label>

        <div class="split-block">
          <div class="split-bar" aria-hidden="true">
            <div
              class="bar-seg seg-food"
              :style="{ width: quickBarActive ? '50%' : '0%' }"
            />
            <div
              class="bar-seg seg-bills"
              :style="{ width: quickBarActive ? '30%' : '0%' }"
            />
            <div
              class="bar-seg seg-shop"
              :style="{ width: quickBarActive ? '20%' : '0%' }"
            />
          </div>

          <div class="split-legend">
            <div>
              <div class="legend-label">
                <span class="legend-dot seg-food" aria-hidden="true" />
                <span>Food</span>
              </div>
              <div class="legend-val amount">
                {{ formatPeso(quickSplit[0]?.amount ?? 0) }}
              </div>
            </div>
            <div>
              <div class="legend-label">
                <span class="legend-dot seg-bills" aria-hidden="true" />
                <span>Bills</span>
              </div>
              <div class="legend-val amount">
                {{ formatPeso(quickSplit[1]?.amount ?? 0) }}
              </div>
            </div>
            <div>
              <div class="legend-label">
                <span class="legend-dot seg-shop" aria-hidden="true" />
                <span>Shopping</span>
              </div>
              <div class="legend-val amount">
                {{ formatPeso(quickSplit[2]?.amount ?? 0) }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="ui-card cat-card mp-scroll">
        <div v-for="cat in expenseCategories" :key="cat.id" class="cat-row">
          <span class="cat-lead">
            <span class="ui-icon-circle cat-icon">
              <CategoryIcon :name="cat.icon" :size="16" />
            </span>
            <span class="cat-name">{{ cat.name }}</span>
          </span>
          <label class="money-field">
            <span class="peso-prefix mono">₱</span>
            <input
              type="text"
              inputmode="decimal"
              class="money-input mono"
              :value="categoryInputs[cat.id] ?? ''"
              placeholder="0"
              :aria-label="`${cat.name} cap`"
              @input="onCategoryCapInput(cat.id, $event)"
            />
          </label>
        </div>
      </div>

      <div class="safe-pill">
        <span class="safe-pill-label">
          Safe spend ({{ daysLeft }} {{ daysLeft === 1 ? 'day' : 'days' }} left)
        </span>
        <span class="safe-pill-val amount">
          {{ safeSpendPerDay !== null ? `${formatPeso(safeSpendPerDay)}/day` : '—' }}
        </span>
      </div>
    </div>

    <div class="step-actions">
      <p v-if="error !== null" class="inline-error" role="alert">
        {{ error }}
      </p>
      <button
        type="button"
        class="btn-primary"
        :disabled="saving"
        @click="$emit('save')"
      >
        {{ saving ? 'Saving…' : 'Save budget & continue' }}
      </button>
      <button
        type="button"
        class="btn-secondary"
        :disabled="saving"
        @click="$emit('skip')"
      >
        Skip for now
      </button>
    </div>
  </section>
</template>
<style scoped>
.step-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  padding-top: 6px;
}

.step-enter {
  animation: stepSlideIn 220ms var(--ease-standard);
}

@keyframes stepSlideIn {
  from {
    opacity: 0;
    transform: translateY(7px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.step-top {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.step-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 4px;
}

.heading-lg {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.25;
}

.step-blurb {
  margin: 4px 0 0;
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--color-textDim);
}

.btn-primary {
  width: 100%;
  min-height: 46px;
  border-radius: 12px;
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
  transition:
    transform var(--dur-press) var(--ease-standard),
    opacity 120ms ease;
}

.btn-primary:active:not(:disabled) {
  transform: scale(0.985);
}

.btn-primary:disabled {
  opacity: 0.5;
}

.btn-secondary {
  width: 100%;
  min-height: 44px;
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  font-size: var(--text-sm);
  font-weight: 600;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color 120ms ease;
}

.btn-secondary:active:not(:disabled) {
  transform: scale(0.985);
}

.btn-secondary:disabled {
  opacity: 0.5;
}

.money-field {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
}

.peso-prefix {
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-textDim);
}

.money-input {
  width: 104px;
  min-height: 44px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--surface-canvas);
  color: var(--color-text);
  font-size: 16px;
  font-weight: 700;
  text-align: right;
}

.inline-error {
  margin: 0;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--surface-danger-tint);
  color: var(--color-danger);
  font-size: 12px;
  font-weight: 600;
}

.mode-toggle {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 4px;
  padding: 4px;
  border-radius: var(--radius-tile);
  background: var(--surface-subtle);
}

.mode-btn {
  min-height: 44px;
  border-radius: 10px;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-textDim);
  transition:
    background-color 140ms ease,
    color 140ms ease;
}

.mode-btn.active {
  background: var(--surface-card);
  color: var(--color-text);
  box-shadow: var(--shadow-card);
}

.quick-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  border: 1px solid var(--color-border);
}

.quick-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.quick-chip {
  min-height: 44px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: 12px;
  font-weight: 700;
}

.quick-chip.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.quick-input-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.quick-peso {
  font-size: 20px;
  font-weight: 800;
  color: var(--color-accentText);
}

.quick-input {
  width: 100%;
  min-height: 46px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--surface-canvas);
  color: var(--color-text);
  font-size: 18px;
  font-weight: 800;
}

.split-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 2px;
}

.split-bar {
  height: 10px;
  width: 100%;
  border-radius: var(--radius-pill);
  overflow: hidden;
  display: flex;
  background: var(--surface-subtle);
}

.bar-seg {
  height: 100%;
  transition: width 320ms var(--ease-standard);
}

.seg-food {
  background: var(--color-primary);
}

.seg-bills {
  background: var(--color-chartMuted);
}

.seg-shop {
  background: var(--color-accent);
}

.split-legend {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.legend-label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--color-textDim);
}

.legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}

.legend-val {
  margin-top: 2px;
  font-size: 12px;
  color: var(--color-text);
}

.cat-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 256px;
  padding: 12px;
  border: 1px solid var(--color-border);
}

.cat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.cat-lead {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.cat-icon {
  width: 32px;
  height: 32px;
}

.cat-name {
  font-size: var(--text-sm);
  font-weight: 700;
}

.safe-pill {
  padding: 12px 14px;
  border-radius: var(--radius-tile);
  background: var(--surface-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-sm);
}

.safe-pill-label {
  color: var(--color-textDim);
}

.safe-pill-val {
  color: var(--color-primary);
}

@media (prefers-reduced-motion: reduce) {
  .step-enter {
    animation: none !important;
    transform: none !important;
  }

  .bar-seg,
  .btn-primary,
  .btn-secondary,
  .mode-btn {
    transition-duration: 120ms !important;
  }

  .btn-primary:active:not(:disabled),
  .btn-secondary:active:not(:disabled) {
    transform: none !important;
  }
}
</style>