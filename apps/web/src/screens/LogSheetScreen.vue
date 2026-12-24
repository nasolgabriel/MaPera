<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { isSavingsAccount } from '../domain/stats';
import { matchSavedItems, suggestedPrice } from '../domain/savedItems';
import { ACCOUNT_TYPE_LABEL } from '../utils/accountDisplay';
import { formatDisplayDate } from '../utils/dateFormat';
import { formatPesoCurrency } from '../utils/money';
import CategoryIcon from '../components/CategoryIcon.vue';
import DatePickerSheet from '../components/DatePickerSheet.vue';
import PaydaySplitSheet from '../components/PaydaySplitSheet.vue';
import SelectSheet, { type SelectOption } from '../components/SelectSheet.vue';
import type { SavedItem, Transaction } from '../db/repositories/types';

type Kind = 'expense' | 'income' | 'saving';
type PickerKind = 'from' | 'to' | 'account' | null;
const KINDS = ['expense', 'income', 'saving'] as const;

const router = useRouter();
const route = useRoute();
const store = useLedgerStore();

const editing = ref<Transaction | null>(null);

const kind = ref<Kind>('expense');
const activeKindIndex = computed(() => KINDS.indexOf(kind.value));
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
const activePicker = ref<PickerKind>(null);
const datePickerOpen = ref(false);
const noteFocused = ref(false);
const noteInput = ref<HTMLInputElement | null>(null);

function dismissNoteFocus(): void {
  noteInput.value?.blur();
  noteFocused.value = false;
}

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
  return formatPesoCurrency(centavos.value);
});

const activeAccounts = computed(() => store.accounts.filter((a) => !a.archived));
const regularAccounts = computed(() => activeAccounts.value.filter((a) => !isSavingsAccount(a)));
const savingsAccounts = computed(() => activeAccounts.value.filter((a) => isSavingsAccount(a)));
const accountNameMap = computed(() => new Map(store.accounts.map((a) => [a.id, a.name])));
const accountOptions = computed<SelectOption[]>(() =>
  activeAccounts.value.map((a) => ({
    value: a.id,
    label: a.name,
    subtitle: ACCOUNT_TYPE_LABEL[a.type],
    color: a.essence_color,
  })),
);

const pickerTitle = computed(() => {
  if (activePicker.value === 'from') return 'From account';
  if (activePicker.value === 'to') return 'To account';
  return 'Account';
});

const pickerModelValue = computed(() => {
  if (activePicker.value === 'to') return toAccountId.value ?? '';
  return accountId.value ?? '';
});

function accountLabel(id: string | null): string {
  if (!id) return 'Select account';
  return accountNameMap.value.get(id) ?? 'Select account';
}

function onPickerSelect(id: string): void {
  if (activePicker.value === 'account') {
    accountId.value = id;
    return;
  }
  if (activePicker.value === 'from') {
    const prev = accountId.value;
    accountId.value = id;
    if (toAccountId.value === id) {
      toAccountId.value =
        prev && prev !== id ? prev : activeAccounts.value.find((a) => a.id !== id)?.id ?? null;
    }
    return;
  }
  if (activePicker.value === 'to') {
    const prev = toAccountId.value;
    toAccountId.value = id;
    if (accountId.value === id) {
      accountId.value =
        prev && prev !== id ? prev : activeAccounts.value.find((a) => a.id !== id)?.id ?? null;
    }
  }
}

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
  dismissNoteFocus();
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
  savedItemId.value = null;
  saveAsItem.value = false;
  confirmDelete.value = false;
  applyDefaults();
}

function applyDefaults(): void {
  if (kind.value === 'saving') {
    const fromId = regularAccounts.value[0]?.id ?? activeAccounts.value[0]?.id ?? null;
    const toId =
      savingsAccounts.value.find((a) => a.id !== fromId)?.id ??
      activeAccounts.value.find((a) => a.id !== fromId)?.id ??
      null;
    accountId.value = fromId;
    toAccountId.value = toId;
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
  await store.ensureLoaded();
  const editId = typeof route.query.txn === 'string' ? route.query.txn : null;
  const txn = editId ? store.transactions.find((t) => t.id === editId) : undefined;
  if (!txn) {
    applyDefaults();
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
</script><template>
  <main class="sheet">
    <header class="top-bar">
      <button class="close" type="button" aria-label="Close" @click="router.push('/')">✕</button>
      <div class="kinds" role="tablist">
        <span class="kind-indicator" :style="{ '--i': activeKindIndex }" aria-hidden="true"></span>
        <button
          v-for="k in KINDS"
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

    <section :class="['amount-display', 'ui-card', { empty: centavos === 0 }]" @click="dismissNoteFocus">
      <div class="amount-row">
        <span class="amount">{{ amountLabel }}</span><span v-if="!noteFocused" class="cursor" aria-hidden="true">|</span>
      </div>
      <span class="amount-hint">{{ noteFocused ? 'Tap here to edit amount' : 'Whole pesos · tap . for centavos' }}</span>
    </section>

    <div class="sheet-scroll">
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

      <section v-else-if="!editing && activeAccounts.length < 2" class="saving-empty ui-card">
        <p class="hint">Add a bank, e-wallet, or investment account to log savings.</p>
        <button type="button" class="link-btn" @click="router.push('/accounts')">Add account</button>
      </section>

      <section v-else class="ui-group">
        <div class="ui-group-head">
          <h2 class="ui-group-title">Transfer Accounts</h2>
        </div>
        <div class="ui-card-flush ui-divider-list">
          <div class="detail-row">
            <span class="detail-label">From account</span>
            <button
              type="button"
              class="detail-trigger"
              aria-label="From account"
              @click="activePicker = 'from'"
            >
              <span class="trigger-text">{{ accountLabel(accountId) }}</span>
              <svg class="trigger-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </div>
          <div class="detail-row">
            <span class="detail-label">To account</span>
            <button
              type="button"
              class="detail-trigger"
              aria-label="To account"
              @click="activePicker = 'to'"
            >
              <span class="trigger-text">{{ accountLabel(toAccountId) }}</span>
              <svg class="trigger-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      <section class="ui-group">
        <div class="ui-group-head">
          <h2 class="ui-group-title">Details</h2>
        </div>
        <div class="ui-card-flush ui-divider-list">
          <div :class="['meta-split', { single: kind === 'saving' }]">
            <div v-if="kind !== 'saving'" class="meta-cell">
              <span class="detail-label">Account</span>
              <button
                type="button"
                class="detail-trigger"
                aria-label="Account"
                @click="activePicker = 'account'"
              >
                <span class="trigger-text">{{ accountLabel(accountId) }}</span>
                <svg class="trigger-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            </div>
            <div class="meta-cell">
              <span class="detail-label">Date</span>
              <button
                type="button"
                class="detail-trigger detail-date mono"
                aria-label="Date"
                @click="datePickerOpen = true"
              >
                <span class="trigger-text">{{ formatDisplayDate(date) }}</span>
              </button>
            </div>
          </div>

          <div class="note-wrap">
            <input
              ref="noteInput"
              v-model="note"
              type="text"
              enterkeyhint="done"
              class="note"
              aria-label="Note"
              placeholder="Add a note or saved item…"
              @focus="noteFocused = true"
              @blur="noteFocused = false"
              @keydown.enter.prevent="dismissNoteFocus"
            />
          </div>

          <ul v-if="suggestions.length > 0" class="suggestions">
            <li v-for="(item, i) in suggestions" :key="item.id">
              <button
                type="button"
                :class="['suggestion', { top: i === 0 }]"
                @mousedown.prevent
                @click="applySuggestion(item)"
              >
                <span class="s-left">
                  <span class="s-name">{{ item.name }}</span>
                  <span class="s-meta">
                    <template v-if="item.description">{{ item.description }} · </template>
                    used <span class="mono">{{ item.use_count }}×</span>
                  </span>
                </span>
                <span :class="['s-price', 'amount', { lead: i === 0 }]">{{ formatPesoCurrency(suggestedPrice(item)) }}</span>
              </button>
            </li>
          </ul>

          <label v-if="canSaveAsItem" class="as-item">
            <input v-model="saveAsItem" type="checkbox" class="as-item-box" />
            <span>Save to Saved Items</span>
          </label>
        </div>
      </section>
    </div>

    <div class="sheet-dock">
      <div v-if="!noteFocused" class="keypad">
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
    </div>

    <Transition name="sheet">
      <SelectSheet
        v-if="activePicker !== null"
        :model-value="pickerModelValue"
        :options="accountOptions"
        :title="pickerTitle"
        empty-message="No active accounts."
        @update:model-value="onPickerSelect"
        @close="activePicker = null"
      />
    </Transition>

    <Transition name="sheet">
      <DatePickerSheet
        v-if="datePickerOpen"
        v-model="date"
        title="Transaction date"
        :today-iso="store.today"
        @close="datePickerOpen = false"
      />
    </Transition>

    <Transition name="sheet">
      <PaydaySplitSheet v-if="splitTxn" :key="splitTxn.id" :txn="splitTxn" @done="router.push('/')" />
    </Transition>
  </main>
</template>

<style scoped>
.sheet {
  display: flex;
  flex-direction: column;
  height: calc(100dvh - var(--safe-top) - var(--safe-bottom));
  overflow: hidden;
  max-width: 480px;
  margin: 0 auto;
  padding: 8px 16px calc(12px + var(--safe-bottom));
  gap: 8px;
}

.top-bar {
  flex: none;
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
  position: relative;
  flex: 1;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  padding: 4px;
  border-radius: var(--radius-pill);
  background: var(--surface-card);
  box-shadow: var(--shadow-card);
}

.kind-indicator {
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 4px;
  width: calc((100% - 8px) / 3);
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  transform: translateX(calc(var(--i, 0) * 100%));
  transition: transform var(--dur-open) var(--ease-spring);
  pointer-events: none;
}

.kind {
  position: relative;
  z-index: 1;
  min-height: 38px;
  min-width: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-textDim);
  font-size: var(--text-sm);
  font-weight: 600;
  transition: color var(--dur-move) var(--ease-standard);
}

.kind.active {
  color: var(--color-onPrimary);
  font-weight: 700;
}

.amount-display {
  flex: none;
  text-align: center;
  padding: 10px 14px 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.sheet-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 10px;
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
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.meta-split.single {
  grid-template-columns: 1fr;
}

.meta-cell {
  min-width: 0;
  min-height: 48px;
  padding: 4px 0;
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

.detail-trigger {
  min-width: 0;
  min-height: 44px;
  flex: 1;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-size: var(--text-base);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  text-align: right;
}

.trigger-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trigger-chevron {
  flex: none;
  color: var(--color-textDim);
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

.sheet-dock {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.keypad {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: clamp(6px, 1dvh, 10px);
}

.key {
  height: clamp(44px, 6dvh, 54px);
  min-height: 44px;
  border-radius: var(--radius-tile);
  background: var(--surface-card);
  box-shadow: var(--shadow-card);
  border: var(--key-border);
  color: var(--color-text);
  font-family: 'Spline Sans Mono', monospace;
  font-variant-numeric: tabular-nums;
  font-size: clamp(20px, 2.7dvh, 24px);
  font-weight: 600;
  transition: transform var(--dur-press) var(--ease-standard), background-color 120ms ease;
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
  .key {
    animation: none;
    transition: none;
  }

  .kind-indicator {
    transition: none !important;
  }

  .cat:active,
  .key:active {
    transform: none !important;
  }

  .kind {
    transition-property: color !important;
    transition-duration: 120ms !important;
  }
}
</style>
