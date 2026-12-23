<script setup lang="ts">
// §6.3 "+ add" on a goal — moves money into the goal's linked savings account.
// The transfer + saved_amount bump happen in the store (store.addToGoal); this sheet just
// collects amount + source. Source is a REGULAR account (regular→savings = an S contribution, §7.2).
import { computed, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import { isSavingsAccount } from '../domain/stats';
import { useSheetGuard } from '../composables/useSheetGuard';
import { applyMoneyInputEvent, parseMoneyToCentavos } from '../utils/moneyInput';
import SelectSheet, { type SelectOption } from './SelectSheet.vue';
import type { Goal } from '../db/repositories/types';

const props = defineProps<{ goal: Goal; busy?: boolean }>();
const emit = defineEmits<{ confirm: [sourceId: string, amount: number]; close: [] }>();

useSheetGuard(() => emit('close'));
const store = useLedgerStore();
const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

/** Regular (non-savings) active accounts — money to save comes from these. */
const sourceAccounts = computed(() =>
  store.accounts.filter((a) => !a.archived && !isSavingsAccount(a)),
);

const amountText = ref('');
const sourceId = ref(sourceAccounts.value[0]?.id ?? '');
const pickingSource = ref(false);
const isBusy = computed(() => props.busy ?? false);

const sourceOptions = computed<SelectOption[]>(() =>
  sourceAccounts.value.map((a) => ({
    value: a.id,
    label: a.name,
    color: a.essence_color,
  })),
);

const sourceLabel = computed(
  () => store.accounts.find((a) => a.id === sourceId.value)?.name ?? 'Select account',
);

const amountError = computed(() => {
  if (amountText.value.trim() === '') return null;
  return parseMoneyToCentavos(amountText.value, { allowNegative: false }) !== null
    ? null
    : 'Enter a valid peso amount.';
});

/** Pesos-as-typed → integer centavos. */
const amount = computed(() => parseMoneyToCentavos(amountText.value, { allowNegative: false }) ?? 0);

function onAmountInput(e: Event): void {
  amountText.value = applyMoneyInputEvent(e, amountText.value, { allowNegative: false });
}

const canConfirm = computed(
  () => !isBusy.value && amountError.value === null && amount.value > 0 && sourceId.value !== '',
);

function confirm(): void {
  if (!canConfirm.value) return;
  emit('confirm', sourceId.value, amount.value);
}
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel" role="dialog" aria-modal="true" :aria-label="`Add to ${goal.name}`">
      <h2 class="title">Add to {{ goal.name }}</h2>

      <label class="field">
        <span class="field-label">Amount</span>
        <div class="amount-row">
          <span class="peso mono">₱</span>
          <input
            type="text"
            :value="amountText"
            class="amount mono"
            inputmode="decimal"
            placeholder="0.00"
            aria-label="Amount to add"
            @input="onAmountInput"
          />
        </div>
        <p v-if="amountError" class="error" role="alert">{{ amountError }}</p>
      </label>

      <div class="field">
        <span class="field-label">From</span>
        <button
          type="button"
          class="source picker-btn"
          aria-label="Source account"
          @click="pickingSource = true"
        >
          <span class="picker-text">{{ sourceLabel }}</span>
          <svg
            class="picker-chevron"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>

      <p v-if="amount > 0" class="preview mono">{{ peso.format(amount / 100) }} → {{ goal.name }}</p>

      <div class="actions">
        <button type="button" class="cancel" @click="emit('close')">Cancel</button>
        <button type="button" class="add" :disabled="!canConfirm" @click="confirm">{{ isBusy ? '…' : 'Add' }}</button>
      </div>
    </section>

    <Transition name="sheet">
      <SelectSheet
        v-if="pickingSource"
        v-model="sourceId"
        :options="sourceOptions"
        title="Source account"
        empty-message="No regular accounts available."
        @close="pickingSource = false"
      />
    </Transition>
  </div>
</template>

<style scoped>
.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field-label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}
.amount-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  border-bottom: 2px solid var(--color-border);
  padding-bottom: 4px;
}
.amount-row:focus-within {
  border-bottom-color: var(--color-primary);
}
.peso {
  font-size: 20px;
  color: var(--color-textDim);
}
.amount {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--color-text);
  font-size: 28px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.amount:focus {
  outline: none;
}
.source {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: var(--surface-subtle);
  color: var(--color-text);
  font: inherit;
  font-size: 16px;
}
.picker-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
}
.picker-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.picker-chevron {
  flex: none;
  color: var(--color-textDim);
}
.error {
  margin: 0;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-danger);
}
.preview {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-accentText); /* saffron money moment */
}
.actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}
.cancel {
  flex: 1;
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  font-size: var(--text-base);
  font-weight: 700;
}
.add {
  flex: 2;
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
}
.add:disabled {
  opacity: 0.4;
}
</style>
