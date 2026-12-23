<script setup lang="ts">
// §6.3 goal editor — create (goal=null) or edit an existing goal. No wireframe of its own,
// so it stays minimal + on-brand. Persistence goes through store.saveGoal / store.deleteGoal.
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { isSavingsAccount } from '../domain/stats';
import { useSheetGuard } from '../composables/useSheetGuard';
import { formatDisplayDate } from '../utils/dateFormat';
import {
  applyMoneyInputEvent,
  formatCentavosForInput,
  parseMoneyToCentavos,
} from '../utils/moneyInput';
import SelectSheet, { type SelectOption } from './SelectSheet.vue';
import DatePickerSheet from './DatePickerSheet.vue';
import type { Goal } from '../db/repositories/types';

const props = defineProps<{ goal: Goal | null; busy?: boolean }>();
const emit = defineEmits<{ save: [goal: Goal]; remove: [id: string]; close: [] }>();

useSheetGuard(() => emit('close'));
const router = useRouter();
const store = useLedgerStore();
const confirmingDelete = ref(false);
const pickingAccount = ref(false);
const pickingDeadline = ref(false);
const isBusy = computed(() => props.busy ?? false);

/** A goal saves into a savings-flagged account (§8.1). */
const savingsAccounts = computed(() =>
  store.accounts.filter((a) => !a.archived && isSavingsAccount(a)),
);

const name = ref(props.goal?.name ?? '');
const targetText = ref(props.goal ? formatCentavosForInput(props.goal.target_amount) : '');
const deadline = ref(props.goal?.deadline ?? '');
const accountId = ref(props.goal?.account_id ?? savingsAccounts.value[0]?.id ?? '');

const isEdit = computed(() => props.goal !== null);

const accountOptions = computed<SelectOption[]>(() =>
  savingsAccounts.value.map((a) => ({
    value: a.id,
    label: a.name,
    color: a.essence_color,
  })),
);

const accountLabel = computed(
  () => store.accounts.find((a) => a.id === accountId.value)?.name ?? 'Select account',
);

const deadlineLabel = computed(() =>
  deadline.value ? formatDisplayDate(deadline.value, 'Optional') : 'Optional',
);

const targetError = computed(() => {
  if (targetText.value.trim() === '') return null;
  return parseMoneyToCentavos(targetText.value, { allowNegative: false }) !== null
    ? null
    : 'Enter a valid target amount.';
});

/** Pesos-as-typed → integer centavos (2-decimal). */
const targetCentavos = computed(
  () => parseMoneyToCentavos(targetText.value, { allowNegative: false }) ?? 0,
);

function onTargetInput(e: Event): void {
  targetText.value = applyMoneyInputEvent(e, targetText.value, { allowNegative: false });
}

const canSave = computed(
  () =>
    !isBusy.value &&
    name.value.trim() !== '' &&
    targetError.value === null &&
    targetCentavos.value > 0 &&
    accountId.value !== '',
);

function openAccounts(): void {
  emit('close');
  void router.push('/accounts');
}

function requestDelete(): void {
  if (isBusy.value) return;
  if (!confirmingDelete.value) {
    confirmingDelete.value = true;
    return;
  }
  emit('remove', props.goal!.id);
}

function save(): void {
  if (!canSave.value) return;
  emit('save', {
    id: props.goal?.id ?? crypto.randomUUID(),
    name: name.value.trim(),
    target_amount: targetCentavos.value,
    deadline: deadline.value.trim() === '' ? null : deadline.value,
    account_id: accountId.value,
    saved_amount: props.goal?.saved_amount ?? 0, // progress survives an edit
  });
}
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel" role="dialog" aria-modal="true" :aria-label="isEdit ? 'Edit goal' : 'New goal'">
      <h2 class="title">{{ isEdit ? 'Edit goal' : 'New goal' }}</h2>

      <label class="field">
        <span class="field-label">Name</span>
        <input v-model="name" class="text" placeholder="e.g. Laptop fund" aria-label="Goal name" />
      </label>

      <label class="field">
        <span class="field-label">Target</span>
        <div class="amount-row">
          <span class="peso mono">₱</span>
          <input
            type="text"
            :value="targetText"
            class="amount mono"
            inputmode="decimal"
            placeholder="0.00"
            aria-label="Target amount"
            @input="onTargetInput"
          />
        </div>
        <p v-if="targetError" class="error" role="alert">{{ targetError }}</p>
      </label>

      <div v-if="savingsAccounts.length === 0" class="empty-acct">
        <span class="empty-msg">Add a bank, e-wallet, or investment account first.</span>
        <button type="button" class="acct-link" @click="openAccounts">Add account</button>
      </div>
      <div v-else class="field">
        <span class="field-label">Save into</span>
        <button
          type="button"
          class="text picker-btn"
          aria-label="Linked savings account"
          @click="pickingAccount = true"
        >
          <span class="picker-text">{{ accountLabel }}</span>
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

      <div class="field">
        <span class="field-label">Deadline (optional)</span>
        <button
          type="button"
          class="text picker-btn"
          :class="{ placeholder: !deadline }"
          aria-label="Deadline"
          @click="pickingDeadline = true"
        >
          <span class="picker-text">{{ deadlineLabel }}</span>
          <svg
            class="picker-chevron"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
        </button>
      </div>

      <div class="actions">
        <button v-if="isEdit" type="button" class="delete" :disabled="isBusy" aria-label="Delete goal" @click="requestDelete">
          {{ confirmingDelete ? 'Tap again to delete' : 'Delete' }}
        </button>
        <button type="button" class="cancel" @click="emit('close')">Cancel</button>
        <button type="button" class="save" :disabled="!canSave" @click="save">{{ isBusy ? '…' : 'Save' }}</button>
      </div>
    </section>

    <Transition name="sheet">
      <SelectSheet
        v-if="pickingAccount"
        v-model="accountId"
        :options="accountOptions"
        title="Save into"
        empty-message="No savings accounts available."
        @close="pickingAccount = false"
      />
    </Transition>
    <Transition name="sheet">
      <DatePickerSheet
        v-if="pickingDeadline"
        v-model="deadline"
        title="Deadline"
        :clearable="true"
        :today-iso="store.today || undefined"
        @close="pickingDeadline = false"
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
.picker-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
}
.picker-btn.placeholder {
  color: var(--color-textDim);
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
.delete {
  min-height: 48px;
  padding: 0 16px;
  border-radius: var(--radius-pill);
  background: transparent;
  border: 1.5px solid var(--color-danger);
  color: var(--color-danger);
  font-size: var(--text-sm);
  font-weight: 700;
}
.cancel {
  flex: 1;
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  font-size: var(--text-base);
  font-weight: 700;
}
.empty-acct {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border: 1px dashed var(--color-border);
  border-radius: 12px;
}
.empty-msg {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}
.acct-link {
  flex: none;
  min-height: 44px;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-primary);
  font-size: var(--text-sm);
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
