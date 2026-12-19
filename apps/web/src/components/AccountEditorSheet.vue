<script setup lang="ts">
import { computed, ref } from 'vue';
import { useSheetGuard } from '../composables/useSheetGuard';
import { essenceColors } from '../theme/tokens';
import { essenceShades, essenceVars } from '../theme/essence';
import type { Account } from '../db/repositories/types';

const props = defineProps<{ account: Account | null; busy?: boolean }>();
const emit = defineEmits<{ save: [account: Account]; close: [] }>();

useSheetGuard(() => emit('close'));
const isBusy = computed(() => props.busy ?? false);

const TYPES: ReadonlyArray<{ id: Account['type']; label: string }> = [
  { id: 'cash', label: 'cash' },
  { id: 'ewallet', label: 'e-wallet' },
  { id: 'bank', label: 'bank' },
  { id: 'investment', label: 'investment' },
  { id: 'credit_card', label: 'credit' },
];

const COLOR_NAMES: Record<string, string> = {
  '#B3282D': 'Red',
  '#1E3A6E': 'Navy',
  '#0D7A3F': 'Green',
  '#F6B51E': 'Saffron',
  '#7A3FD0': 'Purple',
  '#E8641B': 'Orange',
};

const isEdit = computed(() => props.account !== null);

const name = ref(props.account?.name ?? '');
const type = ref<Account['type']>(props.account?.type ?? 'cash');
const color = ref<string>(props.account?.essence_color ?? essenceColors[0]);
const startingText = ref(props.account ? centavosToText(props.account.starting_balance) : '');
const limitText = ref(props.account?.credit_limit === null || props.account === null ? '' : centavosToText(props.account.credit_limit));
const statementText = ref(props.account?.statement_day === null || props.account === null ? '' : String(props.account.statement_day));
const dueText = ref(props.account?.due_day === null || props.account === null ? '' : String(props.account.due_day));
const pointsText = ref(props.account?.points_rate === null || props.account === null ? '' : centavosToText(props.account.points_rate));

function centavosToText(c: number): string {
  return c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2);
}

function toCentavos(text: string): number | null {
  const trimmed = text.trim().replace(/,/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const negative = trimmed.startsWith('-');
  const [whole, frac = ''] = trimmed.replace('-', '').split('.');
  const centavos = parseInt(whole!, 10) * 100 + parseInt(frac.padEnd(2, '0') || '0', 10);
  return negative ? -centavos : centavos;
}

function toDay(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  const day = parseInt(trimmed, 10);
  return day >= 1 && day <= 31 ? day : null;
}

const isCard = computed(() => type.value === 'credit_card');
const ladder = computed(() => essenceShades(color.value));
const shadeVars = computed(() => essenceVars(color.value));

const startingError = computed(() => {
  if (startingText.value.trim() === '') return null;
  return toCentavos(startingText.value) === null ? 'Enter a valid starting balance.' : null;
});

const limitError = computed(() => {
  if (!isCard.value || limitText.value.trim() === '') return null;
  const val = toCentavos(limitText.value);
  return val !== null && val > 0 ? null : 'Credit limit must be greater than ₱0.';
});

const statementError = computed(() => {
  if (!isCard.value || statementText.value.trim() === '') return null;
  return toDay(statementText.value) === null ? 'Statement day must be between 1 and 31.' : null;
});

const dueError = computed(() => {
  if (!isCard.value || dueText.value.trim() === '') return null;
  return toDay(dueText.value) === null ? 'Due day must be between 1 and 31.' : null;
});

const pointsError = computed(() => {
  if (!isCard.value || pointsText.value.trim() === '') return null;
  const val = toCentavos(pointsText.value);
  return val !== null && val > 0 ? null : 'Points rate must be greater than ₱0.';
});

const validationError = computed(
  () =>
    startingError.value ??
    (isCard.value
      ? (limitError.value ?? statementError.value ?? dueError.value ?? pointsError.value)
      : null),
);

const canSave = computed(
  () => !isBusy.value && name.value.trim() !== '' && validationError.value === null,
);

function save(): void {
  if (!canSave.value) return;
  const starting = startingText.value.trim() === '' ? 0 : toCentavos(startingText.value);
  if (starting === null) return;
  emit('save', {
    id: props.account?.id ?? crypto.randomUUID(),
    name: name.value.trim(),
    type: type.value,
    starting_balance: starting,
    essence_color: color.value,
    archived: props.account?.archived ?? false,
    credit_limit: isCard.value && limitText.value.trim() !== '' ? toCentavos(limitText.value) : null,
    statement_day: isCard.value && statementText.value.trim() !== '' ? toDay(statementText.value) : null,
    due_day: isCard.value && dueText.value.trim() !== '' ? toDay(dueText.value) : null,
    points_rate: isCard.value && pointsText.value.trim() !== '' ? toCentavos(pointsText.value) : null,
  });
}
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel" role="dialog" aria-modal="true" :aria-label="isEdit ? 'Edit account' : 'New account'">
      <h2 class="title">{{ isEdit ? 'Edit account' : 'New account' }}</h2>

      <label class="field">
        <span class="field-label">Name</span>
        <input v-model="name" class="text" placeholder="e.g. BPI Savings" aria-label="Account name" />
      </label>

      <div class="field">
        <span class="field-label">Type</span>
        <div class="types">
          <button
            v-for="t in TYPES"
            :key="t.id"
            class="type"
            :class="{ active: type === t.id }"
            :aria-pressed="type === t.id"
            @click="type = t.id"
          >
            {{ t.label }}
          </button>
        </div>
      </div>

      <div class="field">
        <span class="field-label">Account color</span>
        <div class="swatches">
          <button
            v-for="c in essenceColors"
            :key="c"
            class="swatch"
            :class="{ picked: color === c }"
            :style="{ background: c }"
            :aria-label="`Account color ${COLOR_NAMES[c] ?? c}`"
            :aria-pressed="color === c"
            @click="color = c"
          ></button>
        </div>
        <div class="shades" :style="shadeVars">
          <span v-for="(shade, i) in ladder" :key="i" class="shade" :style="{ background: shade }"></span>
        </div>
        <span class="hint">Shades used on chips, rows, and charts</span>
      </div>

      <label class="field">
        <span class="field-label">Starting balance</span>
        <div :class="['amount-row', { invalid: startingError !== null }]">
          <span class="peso mono">₱</span>
          <input
            v-model="startingText"
            class="amount mono"
            inputmode="decimal"
            placeholder="0.00"
            aria-label="Starting balance"
            :aria-invalid="startingError !== null"
          />
        </div>
      </label>

      <div v-if="isCard" class="card-block">
        <span class="field-label">Credit card details</span>
        <label :class="['row-field', { invalid: limitError !== null }]">
          <span class="row-label">credit limit</span>
          <span class="row-input mono">₱ <input v-model="limitText" inputmode="decimal" placeholder="0" aria-label="Credit limit" :aria-invalid="limitError !== null" /></span>
        </label>
        <div class="row-pair">
          <label :class="['row-field', { invalid: statementError !== null }]">
            <span class="row-label">statement</span>
            <span class="row-input mono"><input v-model="statementText" inputmode="numeric" placeholder="15" aria-label="Statement day" :aria-invalid="statementError !== null" /></span>
          </label>
          <label :class="['row-field', { invalid: dueError !== null }]">
            <span class="row-label">due</span>
            <span class="row-input mono"><input v-model="dueText" inputmode="numeric" placeholder="5" aria-label="Due day" :aria-invalid="dueError !== null" /></span>
          </label>
        </div>
        <label :class="['row-field', { invalid: pointsError !== null }]">
          <span class="row-label">points rate</span>
          <span class="row-input mono">1 pt / ₱ <input v-model="pointsText" inputmode="decimal" placeholder="25" aria-label="Pesos per point" :aria-invalid="pointsError !== null" /></span>
        </label>
      </div>

      <p v-if="validationError" class="error" role="alert">{{ validationError }}</p>

      <div class="actions">
        <button type="button" class="cancel" @click="emit('close')">Cancel</button>
        <button type="button" class="save" :disabled="!canSave" @click="save">{{ isBusy ? '…' : 'Save account' }}</button>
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
.text {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: var(--surface-subtle);
  color: var(--color-text);
  font: inherit;
  font-size: 16px;
}
.types {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.type {
  min-height: 44px;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 600;
}
.type.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-weight: 700;
}
.swatches {
  display: flex;
  gap: 10px;
}
.swatch {
  width: 44px;
  height: 44px;
  padding: 0;
  border-radius: 50%;
  background-clip: content-box;
  border: 5px solid transparent;
  transition: transform var(--dur-press) var(--ease-standard);
}
.swatch.picked {
  outline: 3px solid var(--color-text);
  outline-offset: -3px;
  transform: scale(1.06);
}
.shades {
  display: flex;
  gap: 6px;
}
.shade {
  flex: 1;
  height: 22px;
  border-radius: 6px;
}
.hint {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}
.card-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-top: 1px solid var(--divider-subtle);
  padding-top: 12px;
}
.row-pair {
  display: flex;
  gap: 8px;
}
.row-pair .row-field {
  flex: 1;
}
.row-field {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: var(--surface-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-sm);
}
.row-field.invalid {
  border-color: var(--color-danger);
}
.row-label {
  color: var(--color-textDim);
}
.row-input {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: var(--text-sm);
  font-weight: 600;
}
.row-input input {
  width: 62px;
  min-width: 0;
  border: none;
  border-bottom: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text);
  font: inherit;
  text-align: right;
}
.row-input input:focus {
  outline: none;
  border-bottom-color: var(--color-primary);
}
.row-input input::placeholder {
  color: var(--color-textDim);
  font-weight: 400;
  opacity: 0.6;
}
.amount-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  border-bottom: 2px solid var(--color-border);
  padding-bottom: 4px;
}
.amount-row.invalid {
  border-bottom-color: var(--color-danger);
}
.error {
  margin: 0;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-danger);
}
.peso {
  font-size: 18px;
  color: var(--color-textDim);
}
.amount {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--color-text);
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.amount:focus {
  outline: none;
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
@media (prefers-reduced-motion: reduce) {
  .swatch {
    transition: none;
  }
}
</style>
