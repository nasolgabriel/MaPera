<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useSheetGuard } from '../composables/useSheetGuard';
import { essenceColors } from '../theme/tokens';
import { essenceShades, essenceVars } from '../theme/essence';
import { normalizeAccountName } from '../db/repositories/accountsRepo';
import { useLedgerStore } from '../stores/ledger';
import {
  applyMoneyInputEvent,
  formatCentavosForInput,
  parseMoneyToCentavos,
} from '../utils/moneyInput';
import type { Account } from '../db/repositories/types';

const props = withDefaults(
  defineProps<{
    account: Account | null;
    busy?: boolean;
    accounts?: Account[];
    canArchive?: boolean | undefined;
    error?: string | null;
  }>(),
  {
    canArchive: undefined,
  },
);
const emit = defineEmits<{
  save: [account: Account];
  archive: [id: string];
  close: [];
  clearError: [];
}>();

useSheetGuard(() => emit('close'));
const store = props.accounts !== undefined ? null : useLedgerStore();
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
const activeAccounts = computed(() =>
  (props.accounts ?? store?.accounts ?? []).filter((a) => !a.archived),
);
const canArchiveResolved = computed(() => props.canArchive ?? activeAccounts.value.length > 1);
const confirmingArchive = ref(false);

const name = ref(props.account?.name ?? '');
const type = ref<Account['type']>(props.account?.type ?? 'cash');
const color = ref<string>(props.account?.essence_color ?? essenceColors[0]);
const startingText = ref(props.account ? formatCentavosForInput(props.account.starting_balance) : '');
const limitText = ref(
  props.account === null || props.account.credit_limit === null
    ? ''
    : formatCentavosForInput(props.account.credit_limit),
);
const statementText = ref(
  props.account === null || props.account.statement_day === null
    ? ''
    : String(props.account.statement_day),
);
const dueText = ref(
  props.account === null || props.account.due_day === null ? '' : String(props.account.due_day),
);
const pointsText = ref(
  props.account === null || props.account.points_rate === null
    ? ''
    : formatCentavosForInput(props.account.points_rate),
);

function toDay(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  const day = parseInt(trimmed, 10);
  return day >= 1 && day <= 31 ? day : null;
}

const isCard = computed(() => type.value === 'credit_card');
const ladder = computed(() => essenceShades(color.value));
const shadeVars = computed(() => essenceVars(color.value));

const nameError = computed(() => {
  const normalized = normalizeAccountName(name.value);
  if (normalized === '') return null;
  const duplicate = activeAccounts.value.some(
    (a) => a.id !== props.account?.id && normalizeAccountName(a.name) === normalized,
  );
  return duplicate ? 'An account with this name already exists.' : null;
});

const startingError = computed(() => {
  if (startingText.value.trim() === '') return null;
  return parseMoneyToCentavos(startingText.value, { allowNegative: true }) === null
    ? 'Enter a valid starting balance.'
    : null;
});

const limitError = computed(() => {
  if (!isCard.value || limitText.value.trim() === '') return null;
  const val = parseMoneyToCentavos(limitText.value, { allowNegative: false });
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
  const val = parseMoneyToCentavos(pointsText.value, { allowNegative: false });
  return val !== null && val > 0 ? null : 'Points rate must be greater than ₱0.';
});

const validationError = computed(
  () =>
    nameError.value ??
    startingError.value ??
    (isCard.value
      ? (limitError.value ?? statementError.value ?? dueError.value ?? pointsError.value)
      : null),
);

const displayError = computed(() => validationError.value ?? (props.error || null));

const canSave = computed(
  () => !isBusy.value && name.value.trim() !== '' && validationError.value === null,
);

const canTriggerArchive = computed(
  () => !isBusy.value && canArchiveResolved.value && !props.account?.archived,
);

watch([name, type, color, startingText, limitText, statementText, dueText, pointsText], () => {
  emit('clearError');
});

watch(
  () => props.account,
  (acc) => {
    name.value = acc?.name ?? '';
    type.value = acc?.type ?? 'cash';
    color.value = acc?.essence_color ?? essenceColors[0];
    startingText.value = acc ? formatCentavosForInput(acc.starting_balance) : '';
    limitText.value =
      acc === null || acc.credit_limit === null ? '' : formatCentavosForInput(acc.credit_limit);
    statementText.value =
      acc === null || acc.statement_day === null ? '' : String(acc.statement_day);
    dueText.value = acc === null || acc.due_day === null ? '' : String(acc.due_day);
    pointsText.value =
      acc === null || acc.points_rate === null ? '' : formatCentavosForInput(acc.points_rate);
    confirmingArchive.value = false;
    emit('clearError');
  },
);

function onNameEnter(e: KeyboardEvent): void {
  (e.target as HTMLInputElement | null)?.blur();
}

function onStartingInput(e: Event): void {
  startingText.value = applyMoneyInputEvent(e, startingText.value, { allowNegative: true });
}

function onLimitInput(e: Event): void {
  limitText.value = applyMoneyInputEvent(e, limitText.value, { allowNegative: false });
}

function onPointsInput(e: Event): void {
  pointsText.value = applyMoneyInputEvent(e, pointsText.value, { allowNegative: false });
}

function startArchive(): void {
  if (!canTriggerArchive.value) return;
  confirmingArchive.value = true;
}

function confirmArchive(): void {
  if (!canTriggerArchive.value || !props.account) return;
  emit('archive', props.account.id);
}

function save(): void {
  if (!canSave.value) return;
  const starting =
    startingText.value.trim() === ''
      ? 0
      : parseMoneyToCentavos(startingText.value, { allowNegative: true });
  if (starting === null) return;
  emit('save', {
    id: props.account?.id ?? crypto.randomUUID(),
    name: name.value.trim(),
    type: type.value,
    starting_balance: starting,
    essence_color: color.value,
    archived: props.account?.archived ?? false,
    credit_limit:
      isCard.value && limitText.value.trim() !== ''
        ? parseMoneyToCentavos(limitText.value, { allowNegative: false })
        : null,
    statement_day: isCard.value && statementText.value.trim() !== '' ? toDay(statementText.value) : null,
    due_day: isCard.value && dueText.value.trim() !== '' ? toDay(dueText.value) : null,
    points_rate:
      isCard.value && pointsText.value.trim() !== ''
        ? parseMoneyToCentavos(pointsText.value, { allowNegative: false })
        : null,
  });
}
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel" role="dialog" aria-modal="true" :aria-label="isEdit ? 'Edit account' : 'New account'">
      <h2 class="title">{{ isEdit ? 'Edit account' : 'New account' }}</h2>

      <label class="field">
        <span class="field-label">Name</span>
        <input
          v-model="name"
          type="text"
          :class="['text', { invalid: nameError !== null }]"
          placeholder="e.g. BPI Savings"
          aria-label="Account name"
          :aria-invalid="nameError !== null"
          enterkeyhint="done"
          @keydown.enter.prevent="onNameEnter"
        />
      </label>

      <div class="field">
        <span class="field-label">Type</span>
        <div class="types">
          <button
            v-for="t in TYPES"
            :key="t.id"
            type="button"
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
            type="button"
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
            type="text"
            :value="startingText"
            class="amount mono"
            inputmode="decimal"
            placeholder="0.00"
            aria-label="Starting balance"
            :aria-invalid="startingError !== null"
            @input="onStartingInput"
          />
        </div>
      </label>

      <div v-if="isCard" class="card-block">
        <span class="field-label">Credit card details</span>
        <label :class="['row-field', { invalid: limitError !== null }]">
          <span class="row-label">credit limit</span>
          <span class="row-input mono">₱ <input type="text" :value="limitText" inputmode="decimal" placeholder="0" aria-label="Credit limit" :aria-invalid="limitError !== null" @input="onLimitInput" /></span>
        </label>
        <div class="row-pair">
          <label :class="['row-field', { invalid: statementError !== null }]">
            <span class="row-label">statement</span>
            <span class="row-input mono"><input v-model="statementText" type="text" inputmode="numeric" placeholder="15" aria-label="Statement day" :aria-invalid="statementError !== null" /></span>
          </label>
          <label :class="['row-field', { invalid: dueError !== null }]">
            <span class="row-label">due</span>
            <span class="row-input mono"><input v-model="dueText" type="text" inputmode="numeric" placeholder="5" aria-label="Due day" :aria-invalid="dueError !== null" /></span>
          </label>
        </div>
        <label :class="['row-field', { invalid: pointsError !== null }]">
          <span class="row-label">points rate</span>
          <span class="row-input mono">1 pt / ₱ <input type="text" :value="pointsText" inputmode="decimal" placeholder="25" aria-label="Pesos per point" :aria-invalid="pointsError !== null" @input="onPointsInput" /></span>
        </label>
      </div>

      <p v-if="displayError" class="error" role="alert">{{ displayError }}</p>

      <div v-if="isEdit && !props.account?.archived" class="archive-block">
        <template v-if="!confirmingArchive">
          <button
            type="button"
            class="archive-btn"
            :disabled="!canTriggerArchive"
            @click="startArchive"
          >
            Archive account
          </button>
          <p v-if="!canArchiveResolved" class="archive-hint">
            At least one active account is required.
          </p>
        </template>
        <div v-else class="archive-confirm">
          <p class="archive-confirm-text">
            Archive {{ props.account?.name }}? Past transactions and statistics stay intact, and it will be hidden from new entries.
          </p>
          <div class="archive-confirm-actions">
            <button
              type="button"
              class="archive-cancel"
              :disabled="isBusy"
              @click="confirmingArchive = false"
            >
              Cancel
            </button>
            <button
              type="button"
              class="archive-confirm-btn"
              :disabled="!canTriggerArchive"
              @click="confirmArchive"
            >
              Confirm archive
            </button>
          </div>
        </div>
      </div>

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
.text.invalid {
  border-color: var(--color-danger);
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
.archive-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-top: 1px solid var(--divider-subtle);
  padding-top: 12px;
}
.archive-btn {
  min-height: 44px;
  padding: 0 16px;
  border-radius: var(--radius-pill);
  background: transparent;
  border: 1.5px solid var(--color-danger);
  color: var(--color-danger);
  font-size: var(--text-sm);
  font-weight: 700;
  align-self: flex-start;
}
.archive-btn:disabled {
  opacity: 0.4;
}
.archive-hint {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-textDim);
}
.archive-confirm {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: 12px;
  border: 1px solid var(--color-danger);
  background: var(--surface-danger-tint);
}
.archive-confirm-text {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.4;
  color: var(--color-text);
}
.archive-confirm-actions {
  display: flex;
  gap: 8px;
}
.archive-cancel {
  flex: 1;
  min-height: 44px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 700;
}
.archive-confirm-btn {
  flex: 1.5;
  min-height: 44px;
  border-radius: var(--radius-pill);
  background: var(--color-danger);
  color: #FFFFFF;
  font-size: var(--text-sm);
  font-weight: 700;
}
.archive-cancel:disabled,
.archive-confirm-btn:disabled {
  opacity: 0.4;
}
@media (prefers-reduced-motion: reduce) {
  .swatch {
    transition: none;
  }
}
</style>
