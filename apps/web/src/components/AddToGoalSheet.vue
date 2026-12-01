<script setup lang="ts">
// §6.3 "+ add" on a goal — moves money into the goal's linked savings account.
// The transfer + saved_amount bump happen in the store (store.addToGoal); this sheet just
// collects amount + source. Source is a REGULAR account (regular→savings = an S contribution, §7.2).
import { computed, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import { isSavingsAccount } from '../domain/stats';
import { useSheetGuard } from '../composables/useSheetGuard';
import type { Goal } from '../db/repositories/types';

const props = defineProps<{ goal: Goal }>();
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
const saving = ref(false);

/** Pesos-as-typed → integer centavos (same 2-decimal converter as PaydaySplitSheet). */
const amount = computed(() => {
  const trimmed = amountText.value.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return 0;
  const [whole, frac = ''] = trimmed.split('.');
  return parseInt(whole!, 10) * 100 + parseInt(frac.padEnd(2, '0') || '0', 10);
});

const canConfirm = computed(() => !saving.value && amount.value > 0 && sourceId.value !== '');

async function confirm(): Promise<void> {
  if (!canConfirm.value) return;
  saving.value = true;
  try {
    emit('confirm', sourceId.value, amount.value);
  } finally {
    saving.value = false;
  }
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
            v-model="amountText"
            class="amount mono"
            inputmode="decimal"
            placeholder="0.00"
            aria-label="Amount to add"
          />
        </div>
      </label>

      <label class="field">
        <span class="field-label">From</span>
        <select v-model="sourceId" class="source" aria-label="Source account">
          <option v-for="a in sourceAccounts" :key="a.id" :value="a.id">{{ a.name }}</option>
        </select>
      </label>

      <p v-if="amount > 0" class="preview mono">{{ peso.format(amount / 100) }} → {{ goal.name }}</p>

      <div class="actions">
        <button class="cancel" @click="emit('close')">Cancel</button>
        <button class="add" :disabled="!canConfirm" @click="confirm">{{ saving ? '…' : 'Add' }}</button>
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
