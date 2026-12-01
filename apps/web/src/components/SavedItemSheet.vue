<script setup lang="ts">
import { computed, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import { useSheetGuard } from '../composables/useSheetGuard';
import type { SavedItem } from '../db/repositories/types';

const props = defineProps<{ item: SavedItem | null }>();
const emit = defineEmits<{ save: [item: SavedItem]; remove: [id: string]; close: [] }>();

useSheetGuard(() => emit('close'));
const store = useLedgerStore();
const confirmingDelete = ref(false);

const name = ref(props.item?.name ?? '');
const description = ref(props.item?.description ?? '');
const priceText = ref(props.item ? centavosToText(props.item.usual_price) : '');
const kind = ref<SavedItem['kind']>(props.item?.kind ?? 'expense');
const categoryId = ref(props.item?.category_id ?? '');

const isEdit = computed(() => props.item !== null);

const categories = computed(() => store.categories.filter((c) => c.kind === kind.value));

const priceCentavos = computed(() => {
  const trimmed = priceText.value.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return 0;
  const [whole, frac = ''] = trimmed.split('.');
  return parseInt(whole!, 10) * 100 + parseInt(frac.padEnd(2, '0') || '0', 10);
});

function centavosToText(c: number): string {
  return c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2);
}

function pickKind(k: SavedItem['kind']): void {
  kind.value = k;
  if (!categories.value.some((c) => c.id === categoryId.value)) categoryId.value = '';
}

const canSave = computed(() => name.value.trim() !== '' && priceCentavos.value > 0);

function requestDelete(): void {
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
            v-model="priceText"
            class="amount mono"
            inputmode="decimal"
            placeholder="0.00"
            aria-label="Usual price"
          />
        </div>
      </label>

      <div class="field">
        <span class="field-label">Kind</span>
        <div class="kinds">
          <button
            v-for="k in (['expense', 'income'] as const)"
            :key="k"
            :class="['kind', { active: kind === k }]"
            @click="pickKind(k)"
          >
            {{ k === 'expense' ? 'Expense' : 'Income' }}
          </button>
        </div>
      </div>

      <label class="field">
        <span class="field-label">Category</span>
        <select v-model="categoryId" class="text" aria-label="Category">
          <option value="">Uncategorized</option>
          <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
      </label>

      <div class="actions">
        <button
          v-if="isEdit"
          class="delete"
          aria-label="Delete saved item"
          @click="requestDelete"
        >
          {{ confirmingDelete ? 'Tap again to delete' : 'Delete' }}
        </button>
        <button class="cancel" @click="emit('close')">Cancel</button>
        <button class="save" :disabled="!canSave" @click="save">Save</button>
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
