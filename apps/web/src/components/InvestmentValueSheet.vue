<script setup lang="ts">
import { computed, ref } from 'vue';
import { useSheetGuard } from '../composables/useSheetGuard';
import { formatPesoCurrency } from '../utils/money';
import {
  applyMoneyInputEvent,
  formatCentavosForInput,
  parseMoneyToCentavos,
} from '../utils/moneyInput';
import type { Account } from '../db/repositories/types';

const props = withDefaults(
  defineProps<{
    account: Account;
    current: number | null;
    busy?: boolean;
  }>(),
  { busy: false },
);
const emit = defineEmits<{ confirm: [value: number]; close: [] }>();

useSheetGuard(() => emit('close'));

const amountText = ref(props.current !== null ? formatCentavosForInput(props.current) : '');

const parsedAmount = computed(() => parseMoneyToCentavos(amountText.value, { allowNegative: false }));

const amountError = computed(() =>
  amountText.value.trim() !== '' && parsedAmount.value === null
    ? 'Enter a valid peso amount.'
    : null,
);

const value = computed(() => parsedAmount.value ?? 0);

function onAmountInput(e: Event): void {
  amountText.value = applyMoneyInputEvent(e, amountText.value, { allowNegative: false });
}

const canConfirm = computed(() => !props.busy && amountError.value === null && value.value > 0);

function confirm(): void {
  if (!canConfirm.value) return;
  emit('confirm', value.value);
}
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel" role="dialog" aria-modal="true" :aria-label="`Log value for ${account.name}`">
      <h2 class="title">{{ account.name }} value</h2>
      <p class="hint">Enter the account's current market value.</p>

      <label class="field">
        <span class="field-label">Current value</span>
        <div class="amount-row">
          <span class="peso mono">₱</span>
          <input
            type="text"
            :value="amountText"
            class="amount mono"
            inputmode="decimal"
            placeholder="0.00"
            aria-label="Current market value"
            @input="onAmountInput"
          />
        </div>
        <p v-if="amountError" class="error" role="alert">{{ amountError }}</p>
      </label>

      <p v-if="value > 0" class="preview mono">market value {{ formatPesoCurrency(value) }}</p>

      <div class="actions">
        <button type="button" class="cancel" @click="emit('close')">Cancel</button>
        <button type="button" class="save" :disabled="!canConfirm" @click="confirm">{{ busy ? '…' : 'Save value' }}</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}
.hint {
  margin: -4px 0 0;
  font-size: var(--text-sm);
  color: var(--color-textDim);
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
  color: var(--color-accentText);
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
.save {
  flex: 2;
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
}
.save:disabled {
  opacity: 0.4;
}
</style>
