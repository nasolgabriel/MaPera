<script setup lang="ts">
import { computed, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import { isSavingsAccount } from '../domain/stats';
import { useSheetGuard } from '../composables/useSheetGuard';
import SelectSheet, { type SelectOption } from './SelectSheet.vue';
import type { SweepOffer } from '../domain/gamification';

const props = defineProps<{ offer: SweepOffer; busy?: boolean }>();
const emit = defineEmits<{ confirm: [sourceId: string, destinationId: string]; close: [] }>();

useSheetGuard(() => emit('close'));
const store = useLedgerStore();
const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

const sourceAccounts = computed(() =>
  store.accounts.filter((a) => !a.archived && !isSavingsAccount(a)),
);
const destinationAccounts = computed(() =>
  store.accounts.filter((a) => !a.archived && isSavingsAccount(a)),
);

const sourceId = ref(sourceAccounts.value[0]?.id ?? '');
const destinationId = ref(destinationAccounts.value[0]?.id ?? '');
const picking = ref<'source' | 'destination' | null>(null);
const isBusy = computed(() => props.busy ?? false);

const sourceOptions = computed<SelectOption[]>(() =>
  sourceAccounts.value.map((a) => ({
    value: a.id,
    label: a.name,
    color: a.essence_color,
  })),
);

const destinationOptions = computed<SelectOption[]>(() =>
  destinationAccounts.value.map((a) => ({
    value: a.id,
    label: a.name,
    color: a.essence_color,
  })),
);

const sourceLabel = computed(
  () => store.accounts.find((a) => a.id === sourceId.value)?.name ?? 'Select account',
);
const destinationLabel = computed(
  () => store.accounts.find((a) => a.id === destinationId.value)?.name ?? 'Select account',
);

const monthLabel = computed(() => {
  const [y, m] = props.offer.month.split('-').map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString('en-PH', { month: 'long' });
});

const canConfirm = computed(
  () =>
    !isBusy.value &&
    sourceId.value !== '' &&
    destinationId.value !== '' &&
    sourceId.value !== destinationId.value,
);

function confirm(): void {
  if (!canConfirm.value) return;
  emit('confirm', sourceId.value, destinationId.value);
}
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel" role="dialog" aria-modal="true" :aria-label="`Sweep ${monthLabel} leftover`">
      <h2 class="title">Sweep {{ monthLabel }} leftover</h2>

      <div class="figure">
        <span class="figure-label">Moving into savings</span>
        <span class="figure-amount amount">{{ peso.format(offer.leftover / 100) }}</span>
        <span class="figure-note">counts ×2 toward your streak</span>
      </div>

      <div class="field">
        <span class="field-label">From</span>
        <button
          type="button"
          class="picker picker-btn"
          aria-label="Source account"
          @click="picking = 'source'"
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

      <div class="field">
        <span class="field-label">Into</span>
        <button
          type="button"
          class="picker picker-btn"
          aria-label="Destination savings account"
          @click="picking = 'destination'"
        >
          <span class="picker-text">{{ destinationLabel }}</span>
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

      <p v-if="destinationAccounts.length === 0" class="warn">
        No savings account to sweep into yet.
      </p>

      <div class="actions">
        <button type="button" class="cancel" @click="emit('close')">Cancel</button>
        <button type="button" class="sweep" :disabled="!canConfirm" @click="confirm">
          {{ isBusy ? '…' : 'Sweep it' }}
        </button>
      </div>
    </section>

    <Transition name="sheet">
      <SelectSheet
        v-if="picking === 'source'"
        v-model="sourceId"
        :options="sourceOptions"
        title="From account"
        empty-message="No regular accounts available."
        @close="picking = null"
      />
      <SelectSheet
        v-else-if="picking === 'destination'"
        v-model="destinationId"
        :options="destinationOptions"
        title="Into savings"
        empty-message="No savings accounts available."
        @close="picking = null"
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
.figure {
  display: flex;
  flex-direction: column;
  gap: 4px;
  border-radius: 16px;
  background: var(--surface-subtle);
  padding: 14px 16px;
}
.figure-label {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-textDim);
}
.figure-amount {
  font-size: 26px;
  font-weight: 800;
  color: var(--color-accentText);
}
.figure-note {
  font-size: var(--text-xs);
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
.picker {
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
.warn {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-danger);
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
.sweep {
  flex: 2;
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
}
.sweep:disabled {
  opacity: 0.4;
}
</style>
