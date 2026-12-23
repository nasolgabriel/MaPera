<script setup lang="ts">
// §7.3 payday split sheet (wireframe A5) — offered after logging income, never forced.
// Allocation amounts come from domain allocateSplit (same precedent as LogSheet's
// isSavingsAccount import); persistence goes through the store.
import { computed, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import { allocateSplit, parsePresetBuckets } from '../domain/split';
import { isSavingsAccount } from '../domain/stats';
import { useSheetGuard } from '../composables/useSheetGuard';
import {
  applyMoneyInputEvent,
  formatCentavosForInput,
  parseMoneyToCentavos,
} from '../utils/moneyInput';
import SelectSheet, { type SelectOption } from './SelectSheet.vue';
import type { SplitBucket } from '../domain/split';
import type { Transaction } from '../db/repositories/types';

const props = defineProps<{ txn: Transaction }>();
const emit = defineEmits<{ done: [] }>();

useSheetGuard(() => emit('done'));
const store = useLedgerStore();

/** Editable bucket rows + the value as typed (pesos or %), converted at the boundary. */
interface Row {
  bucket: SplitBucket;
  text: string;
  invalid: boolean;
}

const rows = ref<Row[]>([]);
const activePresetId = ref<string | null>(null);
const namingPreset = ref(false);
const presetName = ref('');
const applying = ref(false);
const editingTargetRowIndex = ref<number | null>(null);

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
const categoryName = computed(() => new Map(store.categories.map((c) => [c.id, c.name])));
const accountName = computed(() => new Map(store.accounts.map((a) => [a.id, a.name])));
const expenseCategories = computed(() => store.categories.filter((c) => c.kind === 'expense'));
const savingsAccounts = computed(() => store.accounts.filter((a) => !a.archived && isSavingsAccount(a)));

const targetOptions = computed<SelectOption[]>(() => [
  ...expenseCategories.value.map((c) => ({
    value: `budget:${c.id}`,
    label: `${c.name} cap`,
    group: 'Budget caps',
  })),
  ...savingsAccounts.value.map((a) => ({
    value: `account:${a.id}`,
    label: a.name,
    group: 'Savings',
    color: a.essence_color,
  })),
]);

const headline = computed(() => {
  const cat = props.txn.category_id ? categoryName.value.get(props.txn.category_id) ?? 'Income' : 'Income';
  const acct = accountName.value.get(props.txn.account_id) ?? '?';
  return `${cat} → ${acct}`;
});

const result = computed(() => allocateSplit(props.txn.amount, rows.value.map((r) => r.bucket)));
const hasInvalidRow = computed(() => rows.value.some((r) => r.invalid));

const canApply = computed(
  () => !applying.value && rows.value.length > 0 && !hasInvalidRow.value && !result.value.overAllocated,
);

/** `50% · ₱10,000` for percent rows, `₱2,000 fixed` for fixed rows (wireframe A5). */
function rowAmount(index: number): string {
  const alloc = result.value.allocations[index];
  if (!alloc) return '';
  const amount = peso.format(alloc.amount / 100);
  return alloc.bucket.mode === 'percent'
    ? `${(alloc.bucket.value / 100).toLocaleString('en-PH', { maximumFractionDigits: 2 })}% · ${amount}`
    : `${amount} fixed`;
}

// ── boundary conversion: typed text ⇄ integer bucket value (bp or centavos) ──
// Percent → basis points and pesos → centavos are both ×100 at 2-decimal precision.
// Fixed mode (₱) uses comma-formatted currency helpers; percent mode (%) stays plain numeric without commas.
function percentFromText(text: string): number | null {
  const trimmed = text.trim();
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(trimmed)) return null;
  const [whole = '0', frac = ''] = trimmed.split('.');
  return parseInt(whole || '0', 10) * 100 + parseInt(frac.padEnd(2, '0') || '0', 10);
}

function textFromPercentValue(value: number): string {
  return value % 100 === 0 ? String(value / 100) : (value / 100).toFixed(2);
}

function parseRowText(mode: SplitBucket['mode'], text: string): number | null {
  return mode === 'fixed'
    ? parseMoneyToCentavos(text, { allowNegative: false })
    : percentFromText(text);
}

function formatRowText(mode: SplitBucket['mode'], value: number): string {
  return mode === 'fixed' ? formatCentavosForInput(value) : textFromPercentValue(value);
}

function onValueInput(row: Row, e: Event): void {
  if (row.bucket.mode === 'fixed') {
    row.text = applyMoneyInputEvent(e, row.text, { allowNegative: false });
  } else {
    row.text = (e.target as HTMLInputElement).value;
  }
  const trimmed = row.text.trim();
  if (trimmed === '') {
    row.bucket.value = 0;
    row.invalid = false;
  } else {
    const value = parseRowText(row.bucket.mode, row.text);
    if (value !== null) {
      row.bucket.value = value;
      row.invalid = false;
    } else {
      row.bucket.value = 0;
      row.invalid = true;
    }
  }
  activePresetId.value = null;
}

function toggleMode(row: Row): void {
  const prevMode = row.bucket.mode;
  row.bucket.mode = prevMode === 'percent' ? 'fixed' : 'percent';
  const trimmed = row.text.trim();
  if (trimmed === '') {
    row.bucket.value = 0;
    row.invalid = false;
  } else {
    const parsed = parseRowText(prevMode, row.text);
    if (parsed !== null) {
      row.bucket.value = parsed;
      row.invalid = false;
      row.text = formatRowText(row.bucket.mode, parsed);
    } else {
      row.bucket.value = 0;
      row.invalid = true;
    }
  }
  activePresetId.value = null;
}

function onTargetSelect(row: Row, value: string): void {
  const [type, id] = value.split(':', 2);
  if (!id) return;
  row.bucket.target =
    type === 'budget' ? { type: 'budget', category_id: id } : { type: 'account', account_id: id };
  activePresetId.value = null;
}

function targetValue(bucket: SplitBucket): string {
  return bucket.target.type === 'budget'
    ? `budget:${bucket.target.category_id}`
    : `account:${bucket.target.account_id}`;
}

function targetLabel(bucket: SplitBucket): string {
  if (bucket.target.type === 'budget') {
    const name = categoryName.value.get(bucket.target.category_id);
    return name ? `${name} cap` : 'Select target';
  }
  return accountName.value.get(bucket.target.account_id) ?? 'Select target';
}

const editingTargetValue = computed({
  get: () => {
    const idx = editingTargetRowIndex.value;
    if (idx === null || !rows.value[idx]) return '';
    return targetValue(rows.value[idx]!.bucket);
  },
  set: (val: string) => {
    const idx = editingTargetRowIndex.value;
    if (idx === null || !rows.value[idx]) return;
    onTargetSelect(rows.value[idx]!, val);
  },
});

function addRow(): void {
  const target: SplitBucket['target'] = expenseCategories.value[0]
    ? { type: 'budget', category_id: expenseCategories.value[0].id }
    : { type: 'account', account_id: savingsAccounts.value[0]?.id ?? '' };
  rows.value.push({ bucket: { target, mode: 'percent', value: 0 }, text: '0', invalid: false });
  activePresetId.value = null;
}

function removeRow(index: number): void {
  rows.value.splice(index, 1);
  if (editingTargetRowIndex.value === index) editingTargetRowIndex.value = null;
  else if (editingTargetRowIndex.value !== null && editingTargetRowIndex.value > index) {
    editingTargetRowIndex.value -= 1;
  }
  activePresetId.value = null;
}

function pickPreset(id: string): void {
  const preset = store.presets.find((p) => p.id === id);
  const buckets = preset ? parsePresetBuckets(preset.buckets) : null;
  if (!buckets) return; // malformed preset JSON — ignore rather than crash (§ B6 note style)
  rows.value = buckets.map((bucket) => ({
    bucket,
    text: formatRowText(bucket.mode, bucket.value),
    invalid: false,
  }));
  activePresetId.value = id;
}

async function saveAsPreset(): Promise<void> {
  const name = presetName.value.trim();
  if (!name || rows.value.length === 0) return;
  await store.savePreset(name, rows.value.map((r) => r.bucket));
  namingPreset.value = false;
  presetName.value = '';
}

async function apply(): Promise<void> {
  if (!canApply.value) return;
  applying.value = true;
  try {
    await store.applySplit(props.txn, rows.value.map((r) => r.bucket));
    emit('done');
  } finally {
    applying.value = false;
  }
}
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('done')">
    <section class="split-sheet sheet-panel" role="dialog" aria-modal="true" aria-label="Split this income">
      <h2 class="title">Split this income?</h2>

      <div class="income-card">
        <span class="income-label">{{ headline }}</span>
        <span class="income-amount amount">{{ peso.format(txn.amount / 100) }}</span>
      </div>

      <div class="presets">
        <button
          v-for="p in store.presets"
          :key="p.id"
          type="button"
          :class="['preset', { active: activePresetId === p.id }]"
          @click="pickPreset(p.id)"
        >
          {{ p.name }}
        </button>
        <button v-if="!namingPreset" type="button" class="preset" @click="namingPreset = true">+ new</button>
        <template v-else>
          <input v-model="presetName" class="preset-name" placeholder="preset name" @keyup.enter="saveAsPreset" />
          <button type="button" class="preset" :disabled="rows.length === 0 || !presetName.trim()" @click="saveAsPreset">save</button>
        </template>
      </div>

      <div class="buckets">
        <div v-for="(row, i) in rows" :key="i" class="bucket">
          <button
            type="button"
            class="bucket-target"
            :aria-label="`Bucket ${i + 1} target`"
            @click="editingTargetRowIndex = i"
          >
            <span class="bucket-target-label">{{ targetLabel(row.bucket) }}</span>
            <svg
              class="bucket-chevron"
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
          <div class="bucket-controls">
            <button type="button" class="bucket-mode mono" :aria-label="`Bucket ${i + 1} mode`" @click="toggleMode(row)">
              {{ row.bucket.mode === 'percent' ? '%' : '₱' }}
            </button>
            <input
              type="text"
              :class="['bucket-value', 'mono', { invalid: row.invalid }]"
              inputmode="decimal"
              :value="row.text"
              :aria-label="`Bucket ${i + 1} value`"
              :aria-invalid="row.invalid"
              @input="onValueInput(row, $event)"
            />
            <span class="bucket-amount mono">{{ rowAmount(i) }}</span>
            <button type="button" class="bucket-remove" :aria-label="`Remove bucket ${i + 1}`" @click="removeRow(i)">✕</button>
          </div>
          <p v-if="row.invalid" class="bucket-error" role="alert">
            Enter a valid {{ row.bucket.mode === 'percent' ? 'percentage' : 'peso amount' }}.
          </p>
        </div>
        <button type="button" class="add-bucket" @click="addRow">+ bucket</button>
        <div :class="['left-free', 'mono', { over: result.overAllocated }]">
          <span>{{ result.overAllocated ? 'over-allocated' : 'left free' }}</span>
          <span>{{ peso.format(result.leftFree / 100) }}</span>
        </div>
      </div>

      <p class="hint">Mix percentage and fixed peso buckets. You can adjust any row before applying.</p>

      <div class="actions">
        <button type="button" class="skip" @click="emit('done')">Skip</button>
        <button type="button" class="apply" :disabled="!canApply" @click="apply">{{ applying ? '…' : 'Apply split' }}</button>
      </div>
    </section>

    <Transition name="sheet">
      <SelectSheet
        v-if="editingTargetRowIndex !== null"
        v-model="editingTargetValue"
        :options="targetOptions"
        title="Bucket target"
        empty-message="No budget categories or savings accounts available."
        @close="editingTargetRowIndex = null"
      />
    </Transition>
  </div>
</template>

<style scoped>
.split-sheet {
  gap: 12px;
}
.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}
.income-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-radius: 18px;
  background: var(--hero-subtle-bg);
  border: var(--hero-subtle-border);
  padding: 14px 16px;
}
.income-label {
  font-size: var(--text-sm);
  color: #DCE4F2;
}
.income-amount {
  font-size: var(--text-lg);
  font-weight: 800;
  color: #ffc93e; /* saffron money moment */
}
.presets {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.preset {
  min-height: 44px;
  padding: 6px 14px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  font-size: var(--text-sm);
  font-weight: 600;
}
.preset.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-weight: 700;
}
.preset:disabled {
  opacity: 0.4;
}
.preset-name {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: var(--surface-subtle);
  color: var(--color-text);
  font: inherit;
  font-size: 16px;
}
.buckets {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bucket {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  border: 1px solid var(--color-border);
  border-radius: 14px;
  padding: 8px 10px;
}
.bucket-target {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--surface-subtle);
  color: var(--color-text);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
}
.bucket-target-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bucket-chevron {
  flex: none;
  color: var(--color-textDim);
}
.bucket-controls {
  display: flex;
  align-items: center;
  gap: 6px;
}
.bucket-mode {
  min-width: 44px;
  min-height: 44px;
  border-radius: 10px;
  background: var(--surface-subtle);
  font-size: 13px;
}
.bucket-value {
  width: 72px;
  min-height: 44px;
  padding: 0 8px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: 15px;
  text-align: right;
}
.bucket-value.invalid {
  border-color: var(--color-danger);
}
.bucket-amount {
  flex: 1;
  min-width: 0;
  text-align: right;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-accentText);
}
.bucket-remove {
  min-width: 44px;
  min-height: 44px;
  color: var(--color-textDim);
  font-size: var(--text-sm);
}
.bucket-error {
  margin: 0;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-danger);
}
.add-bucket {
  min-height: 44px;
  border: 1px dashed var(--color-border);
  border-radius: 14px;
  color: var(--color-textDim);
  font-size: var(--text-sm);
  font-weight: 600;
}
.left-free {
  display: flex;
  justify-content: space-between;
  border: 1px dashed var(--color-border);
  border-radius: 14px;
  padding: 10px 14px;
  font-size: var(--text-sm);
  color: var(--color-textDim);
}
.left-free.over {
  border-color: var(--color-danger);
  color: var(--color-danger);
  font-weight: 600;
}
.hint {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-textDim);
}
.actions {
  display: flex;
  gap: 8px;
}
.skip {
  flex: 1;
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  font-size: var(--text-base);
  font-weight: 700;
}
.apply {
  flex: 2;
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
}
.apply:disabled {
  opacity: 0.4;
}
</style>
