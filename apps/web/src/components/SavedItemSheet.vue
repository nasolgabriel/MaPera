<script setup lang="ts">
import { computed, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import { useSheetGuard } from '../composables/useSheetGuard';
import {
  applyMoneyInputEvent,
  formatCentavosForInput,
  parseMoneyToCentavos,
} from '../utils/moneyInput';
import SelectSheet, { type SelectOption } from './SelectSheet.vue';
import type { SavedItem } from '../db/repositories/types';

const props = defineProps<{ item: SavedItem | null; busy?: boolean }>();
const emit = defineEmits<{ save: [item: SavedItem]; remove: [id: string]; close: [] }>();

useSheetGuard(() => emit('close'));
const store = useLedgerStore();
const confirmingDelete = ref(false);
const pickingCategory = ref(false);
const isBusy = computed(() => props.busy ?? false);

const name = ref(props.item?.name ?? '');
const description = ref(props.item?.description ?? '');
const priceText = ref(props.item ? formatCentavosForInput(props.item.usual_price) : '');
const kind = ref<SavedItem['kind']>(props.item?.kind ?? 'expense');
const categoryId = ref(props.item?.category_id ?? '');

const isEdit = computed(() => props.item !== null);

const categories = computed(() => store.categories.filter((c) => c.kind === kind.value));

const categoryOptions = computed<SelectOption[]>(() => [
  { value: '', label: 'Uncategorized' },
  ...categories.value.map((c) => ({ value: c.id, label: c.name })),
]);

const categoryLabel = computed(() => {
  if (categoryId.value === '') return 'Uncategorized';
  return store.categories.find((c) => c.id === categoryId.value)?.name ?? 'Uncategorized';
});

const priceError = computed(() => {
  if (priceText.value.trim() === '') return null;
  return parseMoneyToCentavos(priceText.value, { allowNegative: false }) !== null
    ? null
    : 'Enter a valid price.';
});

const priceCentavos = computed(
  () => parseMoneyToCentavos(priceText.value, { allowNegative: false }) ?? 0,
);

function onPriceInput(e: Event): void {
  priceText.value = applyMoneyInputEvent(e, priceText.value, { allowNegative: false });
}

function pickKind(k: SavedItem['kind']): void {
  kind.value = k;
  if (!categories.value.some((c) => c.id === categoryId.value)) categoryId.value = '';
}

const canSave = computed(
  () => !isBusy.value && name.value.trim() !== '' && priceError.value === null && priceCentavos.value > 0,
);

function requestDelete(): void {
  if (isBusy.value) return;
  if (!confirmingDelete.value) {
    confirmingDelete.value = true;
    return;
  }
  emit('remove', props.item!.id);
}

function save(): void {
  if (!canSave.value) return;
  emit('save', {
    id: props.item?.id ?? crypto.randomUUID(),
    name: name.value.trim(),
    description: description.value.trim() === '' ? null : description.value.trim(),
    usual_price: priceCentavos.value,
    last_price: props.item?.last_price ?? null,
    category_id: categoryId.value === '' ? null : categoryId.value,
    kind: kind.value,
    use_count: props.item?.use_count ?? 0,
    last_used_at: props.item?.last_used_at ?? null,
  });
}
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel" role="dialog" aria-modal="true" :aria-label="isEdit ? 'Edit saved item' : 'New saved item'">
      <h2 class="title">{{ isEdit ? 'Edit item' : 'New item' }}</h2>

      <label class="field">
        <span class="field-label">Name</span>
        <input v-model="name" class="text" placeholder="e.g. Ligo Sardines" aria-label="Item name" />
      </label>

      <label class="field">
        <span class="field-label">Description (optional)</span>
        <input
          v-model="description"
          class="text"
          placeholder="e.g. 155g easy-open"
          aria-label="Item description"
        />
      </label>

      <label class="field">
        <span class="field-label">Usual price</span>
        <div class="amount-row">
          <span class="peso mono">₱</span>
          <input
            type="text"
            :value="priceText"
            class="amount mono"
            inputmode="decimal"
            placeholder="0.00"
            aria-label="Usual price"
            @input="onPriceInput"
          />
        </div>
        <p v-if="priceError" class="error" role="alert">{{ priceError }}</p>
      </label>

      <div class="field">
        <span class="field-label">Kind</span>
        <div class="kinds">
          <button
            v-for="k in (['expense', 'income'] as const)"
            :key="k"
            type="button"
            :class="['kind', { active: kind === k }]"
            @click="pickKind(k)"
          >
            {{ k === 'expense' ? 'Expense' : 'Income' }}
          </button>
        </div>
      </div>

      <div class="field">
        <span class="field-label">Category</span>
        <button
          type="button"
          class="text picker-btn"
          aria-label="Category"
          @click="pickingCategory = true"
        >
          <span class="picker-text">{{ categoryLabel }}</span>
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

      <div class="actions">
        <button
          v-if="isEdit"
          type="button"
          class="delete"
          :disabled="isBusy"
          aria-label="Delete saved item"
          @click="requestDelete"
        >
          {{ confirmingDelete ? 'Tap again to delete' : 'Delete' }}
        </button>
        <button type="button" class="cancel" @click="emit('close')">Cancel</button>
        <button type="button" class="save" :disabled="!canSave" @click="save">{{ isBusy ? '…' : 'Save' }}</button>
      </div>
    </section>

    <Transition name="sheet">
      <SelectSheet
        v-if="pickingCategory"
        v-model="categoryId"
        :options="categoryOptions"
        title="Category"
        @close="pickingCategory = false"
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
.kinds {
  display: flex;
  gap: 6px;
}
.kind {
  flex: 1;
  min-height: 44px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 600;
}
.kind.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-weight: 700;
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
