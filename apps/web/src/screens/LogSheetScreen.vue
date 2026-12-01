<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { isSavingsAccount } from '../domain/stats';
import { matchSavedItems, suggestedPrice } from '../domain/savedItems';
import CategoryIcon from '../components/CategoryIcon.vue';
import PaydaySplitSheet from '../components/PaydaySplitSheet.vue';
import type { SavedItem, Transaction } from '../db/repositories/types';

type Kind = 'expense' | 'income' | 'saving';

const router = useRouter();
const route = useRoute();
const store = useLedgerStore();

const editing = ref<Transaction | null>(null);

const kind = ref<Kind>('expense');
/** Whole-peso text by default (e.g. "150" -> ₱150.00, "150.25" -> ₱150.25). */
const amountInput = ref('');
const categoryId = ref<string | null>(null);
const accountId = ref<string | null>(null);
const toAccountId = ref<string | null>(null);
const date = ref(store.today);
const note = ref('');
const saving = ref(false);
const confirmDelete = ref(false);
const splitTxn = ref<Transaction | null>(null);
const savedItemId = ref<string | null>(null);
const saveAsItem = ref(false);

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

function centavosFromInput(raw: string): number {
  if (!raw || raw === '.') return 0;
  const [whole = '0', dec = ''] = raw.split('.');
  const w = parseInt(whole || '0', 10);
  const d = parseInt((dec + '00').slice(0, 2), 10);
  return (Number.isNaN(w) ? 0 : w) * 100 + (Number.isNaN(d) ? 0 : d);
}

function inputFromCentavos(c: number): string {
  if (c <= 0) return '';
  return c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2);
}

const centavos = computed(() => centavosFromInput(amountInput.value));

const amountLabel = computed(() => {
  const raw = amountInput.value;
  if (!raw) return '₱0.00';
  if (raw.endsWith('.')) {
    const whole = Number(raw.slice(0, -1) || '0').toLocaleString('en-PH');
    return `₱${whole}.`;
  }
  const parts = raw.split('.');
  if (parts.length === 2 && parts[1]!.length === 1) {
    const whole = Number(parts[0] || '0').toLocaleString('en-PH');
    return `₱${whole}.${parts[1]}`;
  }
  return peso.format(centavos.value / 100);
});

const regularAccounts = computed(() => store.accounts.filter((a) => !a.archived && !isSavingsAccount(a)));
const savingsAccounts = computed(() => store.accounts.filter((a) => !a.archived && isSavingsAccount(a)));
const activeAccounts = computed(() => store.accounts.filter((a) => !a.archived));

const suggestions = computed<SavedItem[]>(() =>
  editing.value !== null || kind.value === 'saving' || savedItemId.value !== null
    ? []
    : matchSavedItems(store.savedItems, note.value),
);

const canSaveAsItem = computed(
  () => !editing.value && kind.value !== 'saving' && savedItemId.value === null && note.value.trim() !== '',
);

function applySuggestion(item: SavedItem): void {
  kind.value = item.kind;
  categoryId.value = item.category_id;
  amountInput.value = inputFromCentavos(suggestedPrice(item));
  note.value = item.name;
  savedItemId.value = item.id;
  saveAsItem.value = false;
}

watch(note, (text) => {
  if (savedItemId.value === null) return;
  const linked = store.savedItems.find((i) => i.id === savedItemId.value);
  if (linked && text !== linked.name) savedItemId.value = null;
});

const gridCategories = computed(() =>
  kind.value === 'saving' ? [] : store.categories.filter((c) => c.kind === kind.value).slice(0, 12),
);

const canSave = computed(() => {
  if (centavos.value <= 0 || saving.value) return false;
  if (kind.value === 'saving') {
    return !!accountId.value && !!toAccountId.value && accountId.value !== toAccountId.value;
  }
  return !!accountId.value;
});

function pickKind(k: Kind): void {
  kind.value = k;
  categoryId.value = null;
  confirmDelete.value = false;
  applyDefaults();
}

function applyDefaults(): void {
  if (kind.value === 'saving') {
    accountId.value = regularAccounts.value[0]?.id ?? null;
    toAccountId.value = savingsAccounts.value[0]?.id ?? null;
  } else {
    accountId.value = activeAccounts.value[0]?.id ?? null;
    toAccountId.value = null;
  }
}

function tapKey(key: string): void {
  confirmDelete.value = false;
  const cur = amountInput.value;
  if (key === '.') {
    if (cur.includes('.')) return;
    amountInput.value = (cur || '0') + '.';
    return;
  }
  const [whole = '', dec] = cur.split('.');
  if (dec !== undefined) {
    if (dec.length >= 2) return;
    amountInput.value = `${whole}.${dec}${key}`;
    return;
  }
  if (cur === '' && key === '0') return;
  if (whole.length >= 7) return;
  amountInput.value = cur === '0' ? key : cur + key;
}

function backspace(): void {
  confirmDelete.value = false;
  amountInput.value = amountInput.value.slice(0, -1);
}

async function save(): Promise<void> {
  if (!canSave.value || !accountId.value) return;
  saving.value = true;
  try {
    const isSaving = kind.value === 'saving';
    const fields = {
      amount: centavos.value,
      kind: (isSaving ? 'transfer' : kind.value) as 'expense' | 'income' | 'transfer',
      account_id: accountId.value,
      to_account_id: isSaving ? toAccountId.value : null,
      category_id: isSaving ? null : categoryId.value,
      date: date.value,
      note: note.value.trim() || null,
    };
    if (editing.value) {
      await store.updateTransaction({ ...editing.value, ...fields });
    } else {
      let itemId = savedItemId.value;
      if (itemId === null && saveAsItem.value && canSaveAsItem.value) {
        itemId = crypto.randomUUID();
        await store.saveSavedItem({
          id: itemId,
          name: note.value.trim(),
          description: null,
          usual_price: centavos.value,
          last_price: null,
          category_id: categoryId.value,
          kind: fields.kind === 'income' ? 'income' : 'expense',
          use_count: 0,
          last_used_at: null,
        });
      }
      const txn = await store.addTransaction({ ...fields, saved_item_id: itemId });
      if (txn.kind === 'income') {
        splitTxn.value = txn;
        return;
      }
    }
    router.push('/');
  } finally {
    saving.value = false;
  }
}

async function remove(): Promise<void> {
  if (!editing.value || saving.value) return;
  if (!confirmDelete.value) {
    confirmDelete.value = true;
    return;
  }
  saving.value = true;
  try {
    await store.deleteTransaction(editing.value.id);
    router.push('/');
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  if (!store.loaded) await store.load();
  applyDefaults();
  const editId = typeof route.query.txn === 'string' ? route.query.txn : null;
  const txn = editId ? store.transactions.find((t) => t.id === editId) : undefined;
  if (!txn) {
    date.value = store.today;
    return;
  }
  editing.value = txn;
  kind.value = txn.kind === 'transfer' ? 'saving' : txn.kind;
  amountInput.value = inputFromCentavos(txn.amount);
  categoryId.value = txn.category_id;
  accountId.value = txn.account_id;
  toAccountId.value = txn.to_account_id;
  date.value = txn.date;
  note.value = txn.note ?? '';
});
</script>

<template>
  <main class="sheet">
    <!-- Top bar: Close + Segmented Kind Tabs -->
    <header class="top-bar">
      <button class="close" type="button" aria-label="Close" @click="router.push('/')">✕</button>
      <div class="kinds" role="tablist">
        <button
          v-for="k in (['expense', 'income', 'saving'] as const)"
          :key="k"
          role="tab"
          :aria-selected="kind === k"
          :class="['kind', { active: kind === k }]"
          @click="pickKind(k)"
        >
          {{ k === 'expense' ? 'Expense' : k === 'income' ? 'Income' : 'Saving' }}
        </button>
      </div>
    </header>

    <!-- Division 1: Hero Amount Card -->
    <section :class="['amount-display', 'ui-card', { empty: centavos === 0 }]">
      <div class="amount-row">
        <span class="amount">{{ amountLabel }}</span><span class="cursor" aria-hidden="true">|</span>
      </div>
      <span class="amount-hint">Whole pesos · tap . for centavos</span>
    </section>

    <!-- Division 2: Category Grid (or Transfer Route when Saving) -->
    <section v-if="kind !== 'saving'" class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Category</h2>
      </div>
      <div class="cats">
        <button
          v-for="c in gridCategories"
          :key="c.id"
          type="button"
          :class="['cat', { active: categoryId === c.id }]"
          @click="categoryId = categoryId === c.id ? null : c.id"
        >
          <span class="cat-icon">
            <CategoryIcon :name="c.icon" :size="19" :stroke-width="categoryId === c.id ? 2.1 : 1.85" />
          </span>
          <span class="cat-name">{{ c.name }}</span>
        </button>
        <p v-if="gridCategories.length === 0" class="hint">No categories yet.</p>
      </div>
    </section>

    <section v-else-if="savingsAccounts.length === 0" class="saving-empty ui-card">
      <p class="hint">Add a bank, e-wallet, or investment account to log savings.</p>
      <button type="button" class="link-btn" @click="router.push('/accounts')">Add account</button>
    </section>

    <section v-else class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Transfer Accounts</h2>
      </div>
      <div class="ui-card-flush ui-divider-list">
        <label class="detail-row">
          <span class="detail-label">From account</span>
          <select v-model="accountId" class="detail-select">
            <option v-for="a in regularAccounts" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
        </label>
        <label class="detail-row">
          <span class="detail-label">To savings</span>
          <select v-model="toAccountId" class="detail-select">
            <option v-for="a in savingsAccounts" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
        </label>
      </div>
    </section>

    <!-- Division 3: Details Group (Account, Date, Note & Quick-Fill) -->
    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Details</h2>
      </div>
      <div class="ui-card-flush ui-divider-list">
        <div class="meta-split">
          <label v-if="kind !== 'saving'" class="meta-cell">
            <span class="detail-label">Account</span>
            <select v-model="accountId" class="detail-select">
              <option v-for="a in activeAccounts" :key="a.id" :value="a.id">{{ a.name }}</option>
            </select>
          </label>
          <label class="meta-cell">
            <span class="detail-label">Date</span>
            <input v-model="date" type="date" aria-label="Date" class="detail-date mono" />
          </label>
        </div>

        <div class="note-wrap">
          <input
            v-model="note"
            type="text"
            class="note"
            aria-label="Note"
            placeholder="Add a note or saved item…"
          />
        </div>

        <ul v-if="suggestions.length > 0" class="suggestions">
          <li v-for="(item, i) in suggestions" :key="item.id">
            <button type="button" :class="['suggestion', { top: i === 0 }]" @click="applySuggestion(item)">
              <span class="s-left">
                <span class="s-name">{{ item.name }}</span>
                <span class="s-meta">
                  <template v-if="item.description">{{ item.description }} · </template>
                  used <span class="mono">{{ item.use_count }}×</span>
                </span>
              </span>
              <span :class="['s-price', 'amount', { lead: i === 0 }]">{{ peso.format(suggestedPrice(item) / 100) }}</span>
            </button>
          </li>
        </ul>

        <label v-if="canSaveAsItem" class="as-item">
          <input v-model="saveAsItem" type="checkbox" class="as-item-box" />
          <span>Save this log to Saved Items library</span>
        </label>
      </div>
    </section>

    <!-- Division 4: Whole-Peso Keypad & Primary CTA -->
    <div class="keypad">
      <button v-for="d in ['1','2','3','4','5','6','7','8','9']" :key="d" type="button" class="key" @click="tapKey(d)">{{ d }}</button>
      <button type="button" class="key key-muted" aria-label="Decimal point" @click="tapKey('.')">.</button>
      <button type="button" class="key" @click="tapKey('0')">0</button>
      <button type="button" class="key key-muted" aria-label="Backspace" @click="backspace">⌫</button>
    </div>

    <div class="sheet-actions">
      <button
        v-if="editing !== null"
        type="button"
        class="delete-btn"
        :disabled="saving"
        @click="remove"
      >
        {{ confirmDelete ? 'Tap again to delete' : 'Delete' }}
      </button>
      <button type="button" class="save" :disabled="!canSave" @click="save">{{ saving ? '…' : 'Save' }}</button>
    </div>

    <PaydaySplitSheet v-if="splitTxn" :txn="splitTxn" @done="router.push('/')" />
  </main>
</template>

<style scoped>
.sheet {
  display: flex;
  flex-direction: column;
  min-height: calc(100dvh - var(--safe-top) - var(--safe-bottom));
  max-width: 480px;
  margin: 0 auto;
  padding: 12px 16px calc(18px + var(--safe-bottom));
  gap: 12px;
}

.top-bar {
  display: flex;
  align-items: center;
  gap: 8px;
}

.close {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--surface-card);
  color: var(--color-textDim);
  font-size: 16px;
  box-shadow: var(--shadow-card);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}

.kinds {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  padding: 4px;
  border-radius: var(--radius-pill);
  background: var(--surface-card);
  box-shadow: var(--shadow-card);
}

.kind {
  min-height: 38px;
  min-width: 0;
  border-radius: var(--radius-pill);
  color: var(--color-textDim);
  font-size: var(--text-sm);
  font-weight: 600;
  transition: background-color 140ms ease, color 140ms ease;
}

.kind.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-weight: 700;
}

.amount-display {
  text-align: center;
  padding: 16px 14px 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.amount-row {
  display: inline-flex;
  align-items: baseline;
}

.amount-display .amount {
  font-size: 34px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--color-text);
}

.amount-display.empty .amount {
  color: var(--color-textDim);
}

.amount-hint {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.cursor {
  color: var(--color-primary);
  font-size: 30px;
  font-weight: 400;
  margin-left: 1px;
  animation: blink 1.1s step-end infinite;
}

@keyframes blink {
  50% {
    opacity: 0;
  }
}

.cats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.cat {
  min-height: 60px;
  padding: 8px 6px;
  border-radius: var(--radius-tile);
  background: var(--surface-card);
  color: var(--color-text);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  transition: transform var(--dur-press) var(--ease-standard), background-color 140ms ease;
}

:root[data-theme='dark'] .cat {
  border: 1px solid var(--color-border);
}

.cat:active {
  transform: scale(0.97);
}

.cat-icon {
  color: var(--color-primary);
  display: inline-flex;
}

.cat-name {
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.15;
}

.cat.active {
  background: var(--color-accent);
  color: var(--color-onAccent);
}

.cat.active .cat-icon {
  color: var(--color-onAccent);
}

.cat.active .cat-name {
  font-weight: 700;
}

.hint {
  grid-column: 1 / -1;
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.detail-row {
  min-height: 48px;
  padding: 6px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.meta-split {
  display: flex;
  flex-wrap: wrap;
  gap: 0 14px;
}

.meta-cell {
  flex: 1 1 140px;
  min-height: 48px;
  padding: 6px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.detail-label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
  flex: none;
}

.detail-select,
.detail-date {
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-size: var(--text-base);
  font-weight: 700;
  text-align: right;
}

.detail-select:focus,
.detail-date:focus {
  outline: none;
}

.note-wrap {
  padding: 4px 0;
}

.note {
  width: 100%;
  min-height: 44px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-size: 15px;
}

.note:focus {
  outline: none;
}

.note::placeholder {
  color: var(--color-textDim);
}

.suggestions {
  list-style: none;
  margin: 0 -16px;
  padding: 0;
}

.suggestions li {
  border-top: 1px solid var(--divider-subtle);
}

.suggestion {
  width: 100%;
  min-height: 48px;
  padding: 8px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  background: var(--surface-card);
  color: var(--color-text);
  text-align: left;
}

.suggestion.top {
  background: var(--surface-accent-tint);
}

.s-left {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.s-name {
  font-size: var(--text-base);
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.s-meta {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.s-price {
  flex: none;
  font-size: var(--text-base);
  font-weight: 800;
  color: var(--color-text);
}

.s-price.lead {
  color: var(--color-accentText);
}

.as-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 46px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text);
}

.as-item-box {
  width: 20px;
  height: 20px;
  accent-color: var(--color-primary);
}

.keypad {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-top: auto;
}

.key {
  min-height: 50px;
  border-radius: var(--radius-tile);
  background: var(--surface-card);
  box-shadow: var(--shadow-card);
  color: var(--color-text);
  font-family: 'Spline Sans Mono', monospace;
  font-size: 20px;
  font-weight: 600;
  transition: transform var(--dur-press) var(--ease-standard), background-color 120ms ease;
}

:root[data-theme='dark'] .key {
  border: 1px solid var(--color-border);
}

.key:active {
  transform: scale(0.96);
  background: var(--surface-subtle);
}

.key-muted {
  background: var(--surface-subtle);
  color: var(--color-textDim);
}

.saving-empty {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.link-btn {
  flex: none;
  min-height: 44px;
  padding: 0 14px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-primary);
  font-size: var(--text-sm);
  font-weight: 700;
}

.sheet-actions {
  display: flex;
  gap: 8px;
}

.delete-btn {
  min-height: 50px;
  padding: 0 18px;
  border-radius: var(--radius-pill);
  border: 1.5px solid var(--color-danger);
  background: var(--surface-card);
  color: var(--color-danger);
  font-weight: 700;
  font-size: var(--text-base);
}

.delete-btn:disabled {
  opacity: 0.4;
}

.save {
  flex: 1;
  min-height: 50px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-weight: 700;
  font-size: 16px;
}

.save:disabled {
  opacity: 0.4;
}

@media (prefers-reduced-motion: reduce) {
  .cursor,
  .cat,
  .key,
  .kind {
    animation: none;
    transition: none;
  }
}
</style>
