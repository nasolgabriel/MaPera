<script setup lang="ts">
// §7.7 "log current value" — the user periodically enters an investment account's market
// value; the app does the returns math (domain/investments via the store). This sheet only
// collects the ₱ figure; store.logInvestmentValue upserts it for the current month.
import { computed, ref } from 'vue';
import { useSheetGuard } from '../composables/useSheetGuard';
import type { Account } from '../db/repositories/types';

const props = defineProps<{
  account: Account;
  /** Latest logged value (centavos) to prefill, or null when none yet. */
  current: number | null;
  busy?: boolean;
}>();
const emit = defineEmits<{ confirm: [value: number]; close: [] }>();

useSheetGuard(() => emit('close')); // hides the hub button while this sheet is open
const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

// Prefill with the last logged value so a re-log is a small tweak, not a re-type.
const amountText = ref(props.current !== null ? (props.current / 100).toFixed(2) : '');
const isBusy = computed(() => props.busy ?? false);

const amountError = computed(() => {
  const trimmed = amountText.value.trim().replace(/,/g, '');
  if (trimmed === '') return null;
  return /^\d+(\.\d{1,2})?$/.test(trimmed) ? null : 'Enter a valid peso amount.';
});

/** Pesos-as-typed → integer centavos (same 2-decimal converter as AddToGoalSheet). */
const value = computed(() => {
  const trimmed = amountText.value.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return 0;
  const [whole, frac = ''] = trimmed.split('.');
  return parseInt(whole!, 10) * 100 + parseInt(frac.padEnd(2, '0') || '0', 10);
});

const canConfirm = computed(() => !isBusy.value && amountError.value === null && value.value > 0);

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
            v-model="amountText"
            class="amount mono"
            inputmode="decimal"
            placeholder="0.00"
            aria-label="Current market value"
          />
        </div>
        <p v-if="amountError" class="error" role="alert">{{ amountError }}</p>
      </label>

      <p v-if="value > 0" class="preview mono">market value {{ peso.format(value / 100) }}</p>

      <div class="actions">
        <button type="button" class="cancel" @click="emit('close')">Cancel</button>
        <button type="button" class="save" :disabled="!canConfirm" @click="confirm">{{ isBusy ? '…' : 'Save value' }}</button>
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
