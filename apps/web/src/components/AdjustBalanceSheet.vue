<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import BaseSheet from './BaseSheet.vue';
import CategoryIcon from './CategoryIcon.vue';
import DatePickerSheet from './DatePickerSheet.vue';
import {
  ADJUSTMENT_REASON_LABEL,
  ADJUSTMENT_REASONS,
  accountAdjustmentsSummary,
  defaultAdjustmentReason,
  previewAdjustment,
} from '../domain/adjustments';
import { formatDisplayDate } from '../utils/dateFormat';
import { formatPesoCurrency, formatPesoSpaced } from '../utils/money';
import {
  applyMoneyInputEvent,
  formatCentavosForInput,
  parseMoneyToCentavos,
} from '../utils/moneyInput';
import type {
  Account,
  AdjustmentReason,
  BalanceAdjustment,
} from '../db/repositories/types';

const props = withDefaults(
  defineProps<{
    account: Account;
    currentBalance: number;
    adjustments: BalanceAdjustment[];
    todayIso: string;
    busy?: boolean;
    error?: string | null;
  }>(),
  { busy: false, error: null },
);

const emit = defineEmits<{
  confirm: [
    payload: {
      accountId: string;
      actualBalance: number;
      date: string;
      reason: AdjustmentReason;
      note: string | null;
    },
  ];
  remove: [id: string];
  close: [];
}>();

const amountText = ref(formatCentavosForInput(props.currentBalance));
const date = ref(props.todayIso);
const note = ref('');
const reasonTouched = ref(false);
const reason = ref<AdjustmentReason>(defaultAdjustmentReason(props.account, 0));
const pickingDate = ref(false);
const confirmingDeleteId = ref<string | null>(null);

const allowNegative = computed(() => props.account.type === 'credit_card' || props.currentBalance < 0);

const parsedAmount = computed(() =>
  parseMoneyToCentavos(amountText.value, { allowNegative: allowNegative.value }),
);

const amountError = computed(() => {
  if (amountText.value.trim() === '') return null;
  return parsedAmount.value === null ? 'Enter a valid peso amount.' : null;
});

const accountHistory = computed(() =>
  props.adjustments.filter((a) => a.account_id === props.account.id),
);

const summary = computed(() =>
  accountAdjustmentsSummary(props.account.id, props.adjustments),
);

const preview = computed(() => {
  if (parsedAmount.value === null) return null;
  return previewAdjustment(
    props.account,
    props.currentBalance,
    parsedAmount.value,
    date.value,
    reason.value,
    props.adjustments,
  );
});

watch(parsedAmount, (next) => {
  if (reasonTouched.value || next === null) return;
  reason.value = defaultAdjustmentReason(props.account, next - props.currentBalance);
});

const dateLabel = computed(() => formatDisplayDate(date.value));

const deltaTone = computed(() => {
  if (!preview.value || preview.value.delta === 0) return 'flat';
  return preview.value.delta > 0 ? 'good' : 'bad';
});

const deltaText = computed(() => {
  if (!preview.value) return '';
  if (preview.value.delta === 0) return '₱0.00 (balanced)';
  const sign = preview.value.delta > 0 ? '+' : '−';
  return `${sign}${formatPesoSpaced(Math.abs(preview.value.delta))}`;
});

const pctText = computed(() => {
  const pct = preview.value?.periodPct;
  if (pct === null || pct === undefined) return null;
  const sign = pct > 0 ? '+' : '−';
  return `${sign}${Math.abs(pct).toFixed(2)}%`;
});

const apyText = computed(() => {
  const apy = preview.value?.impliedApyPct;
  const days = preview.value?.daysSinceLast;
  if (apy === null || apy === undefined || days === null || days === undefined) return null;
  return `Est. ~${apy.toFixed(apy >= 10 ? 1 : 2)}% p.a. over ${days} ${days === 1 ? 'day' : 'days'}`;
});

const canSave = computed(
  () =>
    !props.busy &&
    amountError.value === null &&
    parsedAmount.value !== null &&
    preview.value !== null &&
    preview.value.delta !== 0,
);

function onAmountInput(e: Event): void {
  amountText.value = applyMoneyInputEvent(e, amountText.value, {
    allowNegative: allowNegative.value,
  });
}

function selectReason(next: AdjustmentReason): void {
  reason.value = next;
  reasonTouched.value = true;
}

function onSave(): void {
  if (!canSave.value || parsedAmount.value === null) return;
  emit('confirm', {
    accountId: props.account.id,
    actualBalance: parsedAmount.value,
    date: date.value,
    reason: reason.value,
    note: note.value.trim() || null,
  });
}

function onDeleteHistory(id: string): void {
  if (props.busy) return;
  if (confirmingDeleteId.value !== id) {
    confirmingDeleteId.value = id;
    return;
  }
  confirmingDeleteId.value = null;
  emit('remove', id);
}

function formatSignedDelta(delta: number): string {
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
  return `${sign}${formatPesoCurrency(Math.abs(delta))}`;
}
</script>

<template>
  <BaseSheet :aria-label="`Adjust balance for ${account.name}`" @close="emit('close')">
    <h2 class="title">Adjust {{ account.name }}</h2>
    <p class="hint">Enter the balance your account shows right now.</p>

    <div class="field">
      <div class="label-row">
        <span class="field-label">Actual balance</span>
        <span class="expected mono">Book {{ formatPesoSpaced(currentBalance) }}</span>
      </div>
      <div :class="['amount-row', { invalid: amountError !== null }]">
        <span class="peso mono">₱</span>
        <input
          type="text"
          :value="amountText"
          class="amount mono"
          inputmode="decimal"
          placeholder="0.00"
          aria-label="Actual balance"
          :aria-invalid="amountError !== null"
          @input="onAmountInput"
        />
      </div>
      <p v-if="allowNegative" class="sub-hint">Use a minus sign if you owe on this card.</p>
      <p v-if="amountError" class="error" role="alert">{{ amountError }}</p>
    </div>

    <div v-if="preview" class="math-card" aria-live="polite">
      <div class="math-row">
        <span class="math-label">Difference</span>
        <span class="math-value mono" :class="deltaTone">
          {{ deltaText }}<template v-if="pctText"> <span class="pct">({{ pctText }})</span></template>
        </span>
      </div>
      <div v-if="apyText" class="math-row">
        <span class="math-label">Implied yield</span>
        <span class="math-value mono good">{{ apyText }}</span>
      </div>
      <p class="math-note">
        Updates account balance only. Budget, Income, and Savings Rate stay unchanged.
      </p>
    </div>

    <div class="field">
      <span class="field-label">Reason</span>
      <div class="chips" role="group" aria-label="Adjustment reason">
        <button
          v-for="item in ADJUSTMENT_REASONS"
          :key="item.id"
          type="button"
          class="chip"
          :class="{ active: reason === item.id }"
          :aria-pressed="reason === item.id"
          @click="selectReason(item.id)"
        >
          {{ item.label }}
        </button>
      </div>
    </div>

    <div class="meta-row">
      <button type="button" class="date-btn" @click="pickingDate = true">
        <CategoryIcon name="calendar" :size="15" :stroke-width="1.8" />
        <span>{{ dateLabel }}</span>
      </button>
      <input
        v-model="note"
        type="text"
        class="note-input"
        placeholder="Optional note (e.g. Oct interest)"
        aria-label="Adjustment note"
      />
    </div>

    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <div class="actions">
      <button type="button" class="cancel" @click="emit('close')">Cancel</button>
      <button type="button" class="save" :disabled="!canSave" @click="onSave">
        {{ busy ? '…' : 'Save adjustment' }}
      </button>
    </div>

    <section v-if="accountHistory.length > 0" class="history">
      <div class="history-head">
        <h3 class="history-title">History ({{ accountHistory.length }})</h3>
        <div class="history-stats mono">
          <span v-if="summary.interestEarned > 0" class="good">
            Interest +{{ formatPesoCurrency(summary.interestEarned) }}
          </span>
          <span v-else>
            Net {{ formatSignedDelta(summary.netAdjustments) }}
          </span>
        </div>
      </div>

      <ul class="history-list ui-divider-list">
        <li v-for="entry in accountHistory.slice(0, 6)" :key="entry.id" class="history-item">
          <div class="history-copy">
            <span class="history-reason">{{ ADJUSTMENT_REASON_LABEL[entry.reason] }}</span>
            <span class="history-meta">
              {{ formatDisplayDate(entry.date) }}<template v-if="entry.note"> · {{ entry.note }}</template>
            </span>
          </div>
          <div class="history-right">
            <span
              class="history-delta mono"
              :class="entry.delta > 0 ? 'good' : entry.delta < 0 ? 'bad' : 'flat'"
            >
              {{ formatSignedDelta(entry.delta) }}
            </span>
            <button
              type="button"
              class="history-del"
              :class="{ confirming: confirmingDeleteId === entry.id }"
              :aria-label="`Delete adjustment from ${entry.date}`"
              @click="onDeleteHistory(entry.id)"
            >
              {{ confirmingDeleteId === entry.id ? 'Confirm?' : 'Undo' }}
            </button>
          </div>
        </li>
      </ul>
    </section>

    <template #overlay>
      <Transition name="sheet">
        <DatePickerSheet
          v-if="pickingDate"
          v-model="date"
          title="Adjustment date"
          :today-iso="todayIso"
          @close="pickingDate = false"
        />
      </Transition>
    </template>
  </BaseSheet>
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

.label-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.field-label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}

.expected {
  font-size: var(--text-xs);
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

.amount-row.invalid {
  border-bottom-color: var(--color-danger);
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

.sub-hint {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.math-card {
  border-radius: 14px;
  background: var(--surface-subtle);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.math-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.math-label {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.math-value {
  font-size: var(--text-sm);
  font-weight: 700;
}

.pct {
  font-weight: 600;
  opacity: 0.85;
}

.good {
  color: var(--color-success);
}

.bad {
  color: var(--color-danger);
}

.flat {
  color: var(--color-textDim);
}

.math-note {
  margin: 2px 0 0;
  padding-top: 6px;
  border-top: 1px solid var(--divider-subtle);
  font-size: var(--text-xs);
  line-height: 1.4;
  color: var(--color-textDim);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  min-height: 36px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-xs);
  font-weight: 600;
}

.chip.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.meta-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.date-btn {
  flex: none;
  min-height: 42px;
  padding: 0 12px;
  border-radius: 12px;
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-xs);
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.note-input {
  flex: 1;
  min-width: 0;
  min-height: 42px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text);
  font-size: var(--text-sm);
}

.note-input:focus {
  outline: none;
  border-color: var(--color-primary);
}

.error {
  margin: 0;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-danger);
}

.actions {
  display: flex;
  gap: 8px;
  margin-top: 2px;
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

.history {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--divider-subtle);
}

.history-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.history-title {
  margin: 0;
  font-size: var(--text-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-textDim);
}

.history-stats {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-textDim);
}

.history-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 8px 0;
}

.history-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.history-reason {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text);
}

.history-meta {
  font-size: var(--text-xs);
  color: var(--color-textDim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.history-delta {
  font-size: var(--text-sm);
  font-weight: 700;
}

.history-del {
  min-height: 28px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-textDim);
  font-size: var(--text-xs);
  font-weight: 600;
}

.history-del.confirming {
  background: var(--color-danger);
  color: #fff;
}
</style>
