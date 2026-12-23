<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useLedgerStore } from '../stores/ledger';
import BackButton from '../components/BackButton.vue';
import CategoryIcon from '../components/CategoryIcon.vue';
import SelectSheet, { type SelectOption } from '../components/SelectSheet.vue';
import { isSavingsAccount } from '../domain/stats';
import { applyDiscount, findRule, ratePercent } from '../domain/discounts';
import { applyMoneyInputEvent, parseMoneyToCentavos } from '../utils/moneyInput';
import type { DiscountRole, FareMode } from '../domain/discounts';

const store = useLedgerStore();

const ROLES: { id: DiscountRole; label: string }[] = [
  { id: 'student', label: 'Student' },
  { id: 'senior', label: 'Senior' },
  { id: 'pwd', label: 'PWD' },
];
const MODES: { id: FareMode; label: string; icon: string }[] = [
  { id: 'jeepney', label: 'Jeepney', icon: 'bus' },
  { id: 'bus_train', label: 'Bus / Train', icon: 'bus' },
];

const role = ref<DiscountRole>('student');
const mode = ref<FareMode>('jeepney');
const baseText = ref('');
const accountId = ref<string | null>(null);
const categoryId = ref<string | null>(null);
const activePicker = ref<'account' | 'category' | null>(null);
const logging = ref(false);
const logged = ref(false);

const payAccounts = computed(() => store.accounts.filter((a) => !a.archived && !isSavingsAccount(a)));
const expenseCategories = computed(() => store.categories.filter((c) => c.kind === 'expense'));

const accountOptions = computed<SelectOption[]>(() =>
  payAccounts.value.map((a) => ({
    value: a.id,
    label: a.name,
    color: a.essence_color,
  })),
);

const categoryOptions = computed<SelectOption[]>(() => [
  { value: '', label: 'Uncategorized' },
  ...expenseCategories.value.map((c) => ({
    value: c.id,
    label: c.name,
  })),
]);

const accountValue = computed({
  get: () => accountId.value ?? '',
  set: (v: string) => {
    accountId.value = v || null;
  },
});

const categoryValue = computed({
  get: () => categoryId.value ?? '',
  set: (v: string) => {
    categoryId.value = v === '' ? null : v;
  },
});

const accountLabel = computed(
  () => store.accounts.find((a) => a.id === accountId.value)?.name ?? 'Select account',
);

const categoryLabel = computed(() => {
  if (categoryId.value === null) return 'Uncategorized';
  return store.categories.find((c) => c.id === categoryId.value)?.name ?? 'Uncategorized';
});

const rule = computed(() => findRule(store.discountRules, role.value, mode.value));

const baseError = computed(() => {
  if (baseText.value.trim() === '') return null;
  return parseMoneyToCentavos(baseText.value, { allowNegative: false }) !== null
    ? null
    : 'Enter a valid fare amount.';
});

const baseCentavos = computed(
  () => parseMoneyToCentavos(baseText.value, { allowNegative: false }) ?? 0,
);

function onBaseInput(e: Event): void {
  baseText.value = applyMoneyInputEvent(e, baseText.value, { allowNegative: false });
}

const result = computed(() =>
  rule.value === null || baseCentavos.value <= 0 ? null : applyDiscount(baseCentavos.value, rule.value),
);

const ruleLine = computed(() =>
  rule.value === null ? '' : `${rule.value.label} · ${ratePercent(rule.value)}% off · rounds to ₱0.25`,
);

const canLog = computed(() => result.value !== null && accountId.value !== null && !logging.value);

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

function pesoExactOrWhole(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  const abs = Math.abs(centavos);
  const opts =
    abs % 100 === 0
      ? { maximumFractionDigits: 0 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return `${sign}₱ ${(abs / 100).toLocaleString('en-PH', opts)}`;
}

function pickRole(next: DiscountRole): void {
  role.value = next;
  logged.value = false;
}

function pickMode(next: FareMode): void {
  mode.value = next;
  logged.value = false;
}

async function logIt(): Promise<void> {
  if (!canLog.value || result.value === null || rule.value === null || accountId.value === null) return;
  logging.value = true;
  try {
    await store.logDiscountedFare({
      ruleId: rule.value.id,
      baseCentavos: result.value.base,
      discountedCentavos: result.value.discounted,
      accountId: accountId.value,
      categoryId: categoryId.value,
      note: rule.value.label,
    });
    baseText.value = '';
    logged.value = true;
  } finally {
    logging.value = false;
  }
}

onMounted(async () => {
  if (!store.loaded) await store.load();
  accountId.value = payAccounts.value[0]?.id ?? null;
  categoryId.value =
    expenseCategories.value.find((c) => /transport|fare|commute/i.test(c.name))?.id ?? null;
});
</script>

<template>
  <main class="screen">
    <header class="screen-head">
      <BackButton to="/more" label="Back to More" />
      <h1 class="title">Fare discounts</h1>
    </header>

    <!-- Division 1: Passenger & Transit Type -->
    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Passenger &amp; Transit</h2>
      </div>
      <div class="ui-card setup-card">
        <div class="roles">
          <button
            v-for="r in ROLES"
            :key="r.id"
            type="button"
            :class="['role', { active: role === r.id }]"
            :aria-pressed="role === r.id"
            @click="pickRole(r.id)"
          >
            {{ r.label }}
          </button>
        </div>

        <div class="modes">
          <button
            v-for="m in MODES"
            :key="m.id"
            type="button"
            :class="['mode', { active: mode === m.id }]"
            :aria-pressed="mode === m.id"
            @click="pickMode(m.id)"
          >
            <CategoryIcon :name="m.icon" :size="18" />
            <span>{{ m.label }}</span>
          </button>
        </div>
      </div>
    </section>

    <!-- Division 2: Regular Fare & Discounted Output -->
    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Fare Calculator</h2>
      </div>

      <div class="ui-card calc-card">
        <label class="base">
          <span class="peso-mark mono">₱</span>
          <input
            type="text"
            :value="baseText"
            class="base-input mono"
            inputmode="decimal"
            placeholder="0.00"
            aria-label="Base fare"
            @input="onBaseInput"
          />
        </label>
        <p v-if="baseError" class="error" role="alert">{{ baseError }}</p>

        <div v-if="result" class="result">
          <span class="rule-line">{{ ruleLine }}</span>
          <span class="discounted amount">{{ peso.format(result.discounted / 100) }}</span>
          <span class="kept">You keep <strong class="mono">{{ peso.format(result.kept / 100) }}</strong></span>
        </div>
        <p v-else class="hint">Enter the regular fare above to calculate the 20% discounted price.</p>
      </div>
    </section>

    <!-- Division 3: Log Details -->
    <section class="ui-group">
      <div class="ui-group-head">
        <h2 class="ui-group-title">Log Details</h2>
      </div>
      <div class="ui-card-flush ui-divider-list">
        <div class="detail-row">
          <span class="chip-label">Pay from</span>
          <button
            type="button"
            class="detail-select picker-btn"
            aria-label="Account"
            @click="activePicker = 'account'"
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
        <div class="detail-row">
          <span class="chip-label">Category</span>
          <button
            type="button"
            class="detail-select picker-btn"
            aria-label="Category"
            @click="activePicker = 'category'"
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
      </div>
    </section>

    <button type="button" class="log-btn" :disabled="!canLog" @click="logIt">
      {{ logging ? '…' : 'Log it as expense' }}
    </button>
    <p v-if="logged" class="logged" role="status">Logged to transactions.</p>

    <div class="yearly-card ui-card">
      <p class="yearly">You saved {{ pesoExactOrWhole(store.discountSavedThisYear) }} with discounts this year</p>
      <p class="footnote">Fare discount rules v{{ store.discountRulesVersion }} · Philippines standard rates</p>
    </div>

    <Transition name="sheet">
      <SelectSheet
        v-if="activePicker === 'account'"
        v-model="accountValue"
        :options="accountOptions"
        title="Pay from"
        empty-message="No regular accounts available."
        @close="activePicker = null"
      />
      <SelectSheet
        v-else-if="activePicker === 'category'"
        v-model="categoryValue"
        :options="categoryOptions"
        title="Category"
        @close="activePicker = null"
      />
    </Transition>
  </main>
</template>

<style scoped>
.screen {
  max-width: 480px;
  margin: 0 auto;
  padding: 12px 16px calc(128px + var(--safe-bottom));
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}

.setup-card,
.calc-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.roles {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  padding: 4px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
}

.role {
  min-height: 38px;
  min-width: 0;
  border-radius: var(--radius-pill);
  color: var(--color-textDim);
  font-size: var(--text-sm);
  font-weight: 700;
}

.role.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.modes {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.mode {
  min-height: 52px;
  border-radius: var(--radius-tile);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-base);
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.mode.active {
  background: var(--color-accent);
  color: var(--color-onAccent);
  font-weight: 700;
}

.base {
  min-height: 52px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 14px;
  border: 2px solid var(--color-primary);
  border-radius: 14px;
  background: var(--surface-subtle);
}

.peso-mark {
  font-size: 20px;
  font-weight: 700;
  color: var(--color-textDim);
}

.base-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--color-text);
  font-size: 22px;
  font-weight: 800;
}

.base-input:focus {
  outline: none;
}

.result {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px;
  border-radius: 16px;
  background: var(--hero-subtle-bg);
}

.rule-line {
  font-size: var(--text-xs);
  color: #93A1B8;
}

.discounted {
  font-size: 28px;
  font-weight: 800;
  color: #FFC93E;
}

.kept {
  font-size: var(--text-sm);
  color: #DCE4F2;
}

.hint {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.detail-row {
  min-height: 50px;
  padding: 6px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.chip-label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}

.detail-select {
  border: none;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-size: var(--text-base);
  font-weight: 700;
  text-align: right;
}

.picker-btn {
  min-width: 0;
  min-height: 44px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.picker-text {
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

.detail-select:focus {
  outline: none;
}

.log-btn {
  min-height: 50px;
  border-radius: var(--radius-pill);
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-md);
  font-weight: 700;
}

.log-btn:disabled {
  opacity: 0.4;
}

.logged {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  text-align: center;
  color: var(--color-success);
}

.yearly-card {
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 16px;
}

.yearly {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-accentText);
}

.footnote {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-textDim);
}
</style>
