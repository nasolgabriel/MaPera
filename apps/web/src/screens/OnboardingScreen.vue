<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import CategoryIcon from '../components/CategoryIcon.vue';
import HubTutorialCard from '../components/HubTutorialCard.vue';
import PinSheet from '../components/PinSheet.vue';
import { registerDismiss } from '../composables/useSheetGuard';
import { normalizeAccountName } from '../db/repositories/accountsRepo';
import type { Account } from '../db/repositories/types';
import { formatCooldown } from '../domain/lock';
import { parsePesoInputToCentavos, splitStarterBudget } from '../domain/onboarding';
import { daysLeftInMonth } from '../domain/split';
import { useLedgerStore } from '../stores/ledger';
import { useLockStore } from '../stores/lock';
import { useOnboardingStore } from '../stores/onboarding';
import { useThemeStore } from '../stores/theme';
import { essenceInk } from '../theme/essence';
import { essenceColors, type ThemePreference } from '../theme/tokens';
import { applyMoneyInputEvent, formatCentavosForInput } from '../utils/moneyInput';

interface PresetAccountDef {
  key: 'gcash' | 'maya' | 'bank' | 'mp2';
  id: string;
  name: string;
  type: 'ewallet' | 'bank' | 'investment';
  essence_color: string;
  bucketLabel: string;
}

interface CustomWalletDraft {
  id: string;
  name: string;
  type: 'ewallet' | 'bank' | 'cash' | 'investment';
  essence_color: string;
  input: string;
}

const PRESET_ACCOUNTS: readonly PresetAccountDef[] = [
  { key: 'gcash', id: 'acc-gcash', name: 'GCash', type: 'ewallet', essence_color: '#1E3A6E', bucketLabel: 'Savings' },
  { key: 'maya', id: 'acc-maya', name: 'Maya', type: 'ewallet', essence_color: '#0D7A3F', bucketLabel: 'Savings' },
  { key: 'bank', id: 'acc-bank', name: 'BPI', type: 'bank', essence_color: '#B3282D', bucketLabel: 'Savings' },
  { key: 'mp2', id: 'acc-mp2', name: 'MP2 Pag-IBIG', type: 'investment', essence_color: '#7A3FD0', bucketLabel: 'Savings' },
];

const CUSTOM_TYPES: ReadonlyArray<{ value: CustomWalletDraft['type']; label: string }> = [
  { value: 'ewallet', label: 'E-wallet' },
  { value: 'bank', label: 'Bank' },
  { value: 'cash', label: 'Cash' },
  { value: 'investment', label: 'Invest' },
];

const QUICK_BUDGET_PESOS = [10000, 15000, 25000, 40000] as const;

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const router = useRouter();
const store = useLedgerStore();
const lock = useLockStore();
const theme = useThemeStore();
const onboarding = useOnboardingStore();

const step = ref(1);
const hydratedFromStore = ref(false);

// Step 2 state
const cashInput = ref('');
const selectedPresets = ref<Record<PresetAccountDef['key'], boolean>>({
  gcash: false,
  maya: false,
  bank: false,
  mp2: false,
});
const presetInputs = ref<Record<PresetAccountDef['key'], string>>({
  gcash: '',
  maya: '',
  bank: '',
  mp2: '',
});
const customWallets = ref<CustomWalletDraft[]>([]);
const addingCustom = ref(false);
const customDraftName = ref('');
const customDraftType = ref<CustomWalletDraft['type']>('ewallet');
const customDraftColor = ref<string>(essenceColors[5]);
const customError = ref<string | null>(null);
const step2Error = ref<string | null>(null);
const savingStep2 = ref(false);
const savedAccountIdsInSession = ref<Set<string>>(new Set());

// Step 3 state
const budgetMode = ref<'quick' | 'category'>('quick');
const quickInput = ref('15,000');
const categoryInputs = ref<Record<string, string>>({});
const categoryEditedManually = ref(false);
const step3Error = ref<string | null>(null);
const savingStep3 = ref(false);
const savedCapCategoriesInSession = ref<Set<string>>(new Set());

// Step 4 state
const hubTapped = ref(false);
const hubHeld = ref(false);

// Step 5 state
const pinSheetOpen = ref(false);

function formatPeso(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  const abs = Math.abs(centavos);
  const pesos = abs / 100;
  return `${sign}₱${pesos.toLocaleString('en-PH', {
    minimumFractionDigits: abs % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function parseOptionalBalance(raw: string): number | null {
  if (raw.trim() === '') return 0;
  return parsePesoInputToCentavos(raw);
}

function accountTypeIcon(type: Account['type']): string {
  if (type === 'bank') return 'bank';
  if (type === 'investment') return 'trending';
  return 'wallet';
}

function hydrateInitialDrafts(): void {
  if (hydratedFromStore.value || !store.loaded) return;
  hydratedFromStore.value = true;

  const activeById = new Map(
    store.accounts.filter((a) => !a.archived).map((a) => [a.id, a]),
  );

  const cashAcct = activeById.get('acc-cash');
  if (cashAcct && cashAcct.starting_balance > 0) {
    cashInput.value = formatCentavosForInput(cashAcct.starting_balance);
  }

  for (const preset of PRESET_ACCOUNTS) {
    const existing = activeById.get(preset.id);
    if (existing) {
      selectedPresets.value[preset.key] = true;
      presetInputs.value[preset.key] =
        existing.starting_balance > 0 ? formatCentavosForInput(existing.starting_balance) : '';
      savedAccountIdsInSession.value.add(preset.id);
    }
  }

  const knownIds = new Set<string>(['acc-cash', ...PRESET_ACCOUNTS.map((p) => p.id)]);
  for (const acct of store.accounts) {
    if (acct.archived || knownIds.has(acct.id)) continue;
    if (acct.type === 'credit_card') continue;
    customWallets.value.push({
      id: acct.id,
      name: acct.name,
      type: acct.type,
      essence_color: acct.essence_color,
      input: acct.starting_balance > 0 ? formatCentavosForInput(acct.starting_balance) : '',
    });
    savedAccountIdsInSession.value.add(acct.id);
  }
}

watch(
  () => store.loaded,
  (isLoaded) => {
    if (isLoaded) hydrateInitialDrafts();
  },
  { immediate: true },
);

onMounted(async () => {
  if (!store.loaded) await store.load();
  hydrateInitialDrafts();
});

// Hardware back / Escape on Steps 2–5 & custom composer
let unregisterStepDismiss: (() => void) | null = null;

watch(
  [step, addingCustom],
  ([curStep, isAdding]) => {
    unregisterStepDismiss?.();
    unregisterStepDismiss = null;
    if (curStep > 1 || isAdding) {
      unregisterStepDismiss = registerDismiss(() => {
        if (addingCustom.value) {
          cancelCustomWallet();
        } else if (step.value > 1) {
          step.value -= 1;
        }
      });
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  unregisterStepDismiss?.();
  unregisterStepDismiss = null;
});

function goBack(): void {
  if (step.value <= 1) return;
  addingCustom.value = false;
  customError.value = null;
  step.value -= 1;
}

function skipOnboarding(): void {
  onboarding.skip();
  void router.replace('/');
}

// Step 2 handlers
const selectedPresetList = computed(() =>
  PRESET_ACCOUNTS.filter((p) => selectedPresets.value[p.key]),
);

const walletCount = computed(
  () => 1 + selectedPresetList.value.length + customWallets.value.length,
);

const step2TotalCentavos = computed<number | null>(() => {
  const cash = parseOptionalBalance(cashInput.value);
  if (cash === null) return null;
  let total = cash;
  for (const p of selectedPresetList.value) {
    const val = parseOptionalBalance(presetInputs.value[p.key]);
    if (val === null) return null;
    total += val;
  }
  for (const c of customWallets.value) {
    const val = parseOptionalBalance(c.input);
    if (val === null) return null;
    total += val;
  }
  return total;
});

function togglePreset(key: PresetAccountDef['key']): void {
  selectedPresets.value[key] = !selectedPresets.value[key];
  step2Error.value = null;
}

function openCustomWallet(): void {
  addingCustom.value = true;
  customDraftName.value = '';
  customDraftType.value = 'ewallet';
  customDraftColor.value = essenceColors[5];
  customError.value = null;
}

function cancelCustomWallet(): void {
  addingCustom.value = false;
  customError.value = null;
}

function isDuplicateWalletName(candidateName: string): boolean {
  const normalized = normalizeAccountName(candidateName);
  if (normalized === '') return false;

  const taken = new Set<string>([
    normalizeAccountName('Cash'),
    ...PRESET_ACCOUNTS.map((p) => normalizeAccountName(p.name)),
    ...customWallets.value.map((c) => normalizeAccountName(c.name)),
    ...store.accounts.filter((a) => !a.archived).map((a) => normalizeAccountName(a.name)),
  ]);
  return taken.has(normalized);
}

function saveCustomWallet(): void {
  const trimmed = customDraftName.value.trim().replace(/\s+/g, ' ');
  if (normalizeAccountName(trimmed) === '') {
    customError.value = 'Enter a wallet name.';
    return;
  }
  if (isDuplicateWalletName(trimmed)) {
    customError.value = 'A wallet with this name already exists.';
    return;
  }

  customWallets.value.push({
    id: `acc-${crypto.randomUUID()}`,
    name: trimmed,
    type: customDraftType.value,
    essence_color: customDraftColor.value,
    input: '',
  });
  addingCustom.value = false;
  customError.value = null;
  step2Error.value = null;
}

function removeCustomWallet(id: string): void {
  customWallets.value = customWallets.value.filter((c) => c.id !== id);
  step2Error.value = null;
}

function onCashBalanceInput(e: Event): void {
  step2Error.value = null;
  cashInput.value = applyMoneyInputEvent(e, cashInput.value, { allowNegative: false });
}

function onPresetBalanceInput(key: PresetAccountDef['key'], e: Event): void {
  step2Error.value = null;
  presetInputs.value[key] = applyMoneyInputEvent(e, presetInputs.value[key], {
    allowNegative: false,
  });
}

function onCustomBalanceInput(wallet: CustomWalletDraft, e: Event): void {
  step2Error.value = null;
  wallet.input = applyMoneyInputEvent(e, wallet.input, { allowNegative: false });
}

function buildAccountRecord(
  id: string,
  defaults: Omit<Account, 'id'>,
): Account {
  const existing = store.accounts.find((a) => a.id === id);
  if (existing) {
    return {
      ...existing,
      name: defaults.name,
      type: defaults.type,
      starting_balance: defaults.starting_balance,
      essence_color: defaults.essence_color,
      archived: false,
    };
  }
  return { id, ...defaults };
}

async function commitStep2(): Promise<void> {
  if (savingStep2.value) return;
  step2Error.value = null;

  const cashBal = parseOptionalBalance(cashInput.value);
  if (cashBal === null) {
    step2Error.value = 'Enter a valid peso amount for Cash.';
    return;
  }

  const toSave: Account[] = [
    buildAccountRecord('acc-cash', {
      name: 'Cash',
      type: 'cash',
      starting_balance: cashBal,
      essence_color: '#1E3A6E',
      archived: false,
      credit_limit: null,
      statement_day: null,
      due_day: null,
      points_rate: null,
    }),
  ];

  for (const preset of selectedPresetList.value) {
    const bal = parseOptionalBalance(presetInputs.value[preset.key]);
    if (bal === null) {
      step2Error.value = `Enter a valid peso amount for ${preset.name}.`;
      return;
    }
    toSave.push(
      buildAccountRecord(preset.id, {
        name: preset.name,
        type: preset.type,
        starting_balance: bal,
        essence_color: preset.essence_color,
        archived: false,
        credit_limit: null,
        statement_day: null,
        due_day: null,
        points_rate: null,
      }),
    );
  }

  for (const custom of customWallets.value) {
    const bal = parseOptionalBalance(custom.input);
    if (bal === null) {
      step2Error.value = `Enter a valid peso amount for ${custom.name}.`;
      return;
    }
    toSave.push(
      buildAccountRecord(custom.id, {
        name: custom.name,
        type: custom.type,
        starting_balance: bal,
        essence_color: custom.essence_color,
        archived: false,
        credit_limit: null,
        statement_day: null,
        due_day: null,
        points_rate: null,
      }),
    );
  }

  const activeIds = new Set(toSave.map((a) => a.id));
  const toArchive = [...savedAccountIdsInSession.value].filter((id) => !activeIds.has(id));

  savingStep2.value = true;
  try {
    for (const acct of toSave) {
      await store.saveAccount(acct);
    }
    for (const id of toArchive) {
      await store.archiveAccount(id);
      savedAccountIdsInSession.value.delete(id);
    }
    for (const id of activeIds) {
      savedAccountIdsInSession.value.add(id);
    }
    step.value = 3;
  } catch (err) {
    step2Error.value = err instanceof Error ? err.message : 'Could not save wallets.';
  } finally {
    savingStep2.value = false;
  }
}

// Step 3 handlers
const expenseCategories = computed(() => store.categories.filter((c) => c.kind === 'expense'));

const quickCentavos = computed<number | null>(() => {
  if (quickInput.value.trim() === '') return 0;
  return parsePesoInputToCentavos(quickInput.value);
});

const quickSplit = computed(() => splitStarterBudget(quickCentavos.value ?? 0));

const quickBarActive = computed(() => quickCentavos.value !== null && quickCentavos.value > 0);

const quickTotalMatchesChip = computed(() => {
  if (quickCentavos.value === null) return null;
  return quickCentavos.value % 100 === 0 ? quickCentavos.value / 100 : null;
});

function selectQuickBudget(pesos: number): void {
  step3Error.value = null;
  quickInput.value = formatCentavosForInput(pesos * 100);
}

function onQuickBudgetInput(e: Event): void {
  step3Error.value = null;
  quickInput.value = applyMoneyInputEvent(e, quickInput.value, { allowNegative: false });
}

function populateCategoryDraftsFromQuickOrStore(): void {
  const existingByCat = new Map(
    store.liveMonthBudgets.map((b) => [b.category_id, b.cap_amount]),
  );
  const next: Record<string, string> = {};
  const quickTotal = quickCentavos.value ?? 0;

  if (quickTotal > 0) {
    const splitByCat = new Map(quickSplit.value.map((s) => [s.categoryId, s.amount]));
    for (const cat of expenseCategories.value) {
      const amount = splitByCat.get(cat.id) ?? existingByCat.get(cat.id) ?? 0;
      next[cat.id] = amount > 0 ? formatCentavosForInput(amount) : '';
    }
  } else {
    for (const cat of expenseCategories.value) {
      const amount = existingByCat.get(cat.id) ?? store.capsByCategory.get(cat.id) ?? 0;
      next[cat.id] = amount > 0 ? formatCentavosForInput(amount) : '';
    }
  }
  categoryInputs.value = next;
}

function switchBudgetMode(mode: 'quick' | 'category'): void {
  step3Error.value = null;
  if (mode === 'category' && !categoryEditedManually.value) {
    populateCategoryDraftsFromQuickOrStore();
  }
  budgetMode.value = mode;
}

function onCategoryCapInput(catId: string, e: Event): void {
  step3Error.value = null;
  categoryEditedManually.value = true;
  const prev = categoryInputs.value[catId] ?? '';
  categoryInputs.value[catId] = applyMoneyInputEvent(e, prev, { allowNegative: false });
}

const step3TotalCentavos = computed<number | null>(() => {
  if (budgetMode.value === 'quick') {
    return quickCentavos.value;
  }
  let sum = 0;
  for (const cat of expenseCategories.value) {
    const val = parseOptionalBalance(categoryInputs.value[cat.id] ?? '');
    if (val === null) return null;
    sum += val;
  }
  return sum;
});

const daysLeft = computed(() => daysLeftInMonth(store.today, store.liveMonth));

const safeSpendPerDay = computed<number | null>(() => {
  if (daysLeft.value <= 0 || step3TotalCentavos.value === null) return null;
  return Math.round(step3TotalCentavos.value / daysLeft.value);
});

async function saveBudgetAndContinue(): Promise<void> {
  if (savingStep3.value) return;
  step3Error.value = null;

  const targetCaps = new Map<string, number>();

  if (budgetMode.value === 'quick') {
    const total = parseOptionalBalance(quickInput.value);
    if (total === null) {
      step3Error.value = 'Enter a valid monthly budget amount.';
      return;
    }
    for (const item of splitStarterBudget(total)) {
      if (item.amount > 0) targetCaps.set(item.categoryId, item.amount);
    }
  } else {
    for (const cat of expenseCategories.value) {
      const val = parseOptionalBalance(categoryInputs.value[cat.id] ?? '');
      if (val === null) {
        step3Error.value = `Enter a valid peso amount for ${cat.name}.`;
        return;
      }
      if (val > 0) targetCaps.set(cat.id, val);
    }
  }

  savingStep3.value = true;
  try {
    const toClear = [...savedCapCategoriesInSession.value].filter((id) => !targetCaps.has(id));
    for (const id of toClear) {
      await store.setCap(id, 0, store.liveMonth);
      savedCapCategoriesInSession.value.delete(id);
    }
    for (const [catId, amount] of targetCaps) {
      await store.setCap(catId, amount, store.liveMonth);
      savedCapCategoriesInSession.value.add(catId);
    }
    step.value = 4;
  } catch (err) {
    step3Error.value = err instanceof Error ? err.message : 'Could not save budget caps.';
  } finally {
    savingStep3.value = false;
  }
}

async function skipCapsAndContinue(): Promise<void> {
  if (savingStep3.value) return;
  step3Error.value = null;
  savingStep3.value = true;
  try {
    for (const id of [...savedCapCategoriesInSession.value]) {
      await store.setCap(id, 0, store.liveMonth);
    }
    savedCapCategoriesInSession.value.clear();
    step.value = 4;
  } finally {
    savingStep3.value = false;
  }
}

// Step 5 summary + PIN
const activeAccounts = computed(() => store.accounts.filter((a) => !a.archived));

const totalStartingBalance = computed(() =>
  activeAccounts.value.reduce((sum, a) => sum + (store.accountBalances.get(a.id) ?? 0), 0),
);

const totalLiveMonthCap = computed(() =>
  store.liveMonthBudgets.reduce((sum, b) => sum + b.cap_amount, 0),
);

const pinSheetError = computed(() =>
  lock.throttled
    ? `Too many attempts · try again in ${formatCooldown(lock.cooldownLeftMs)}`
    : lock.error,
);

function openPinSheet(): void {
  lock.clearError();
  pinSheetOpen.value = true;
}

async function onPinDone(payload: { pin: string; oldPin: string | null }): Promise<void> {
  if (!lock.enabled) {
    if (await lock.enableLock(payload.pin)) {
      pinSheetOpen.value = false;
    }
    return;
  }
  if (payload.oldPin !== null && (await lock.changePin(payload.oldPin, payload.pin))) {
    pinSheetOpen.value = false;
  }
}

function finishOnboarding(): void {
  onboarding.complete();
  void router.replace('/');
}
</script>

<template>
  <main class="screen">
    <!-- Top Chrome -->
    <header class="chrome">
      <div class="chrome-row">
        <button
          type="button"
          class="chrome-back"
          :class="{ hidden: step === 1 }"
          :tabindex="step === 1 ? -1 : 0"
          :aria-hidden="step === 1"
          @click="goBack"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M19 12H5" />
            <path d="m12 19-7-7 7-7" />
          </svg>
          <span>Back</span>
        </button>

        <span class="step-label">Step {{ step }} of 5</span>

        <button type="button" class="chrome-skip" @click="skipOnboarding">
          Skip
        </button>
      </div>

      <div
        class="progress-track"
        role="progressbar"
        :aria-valuenow="step"
        aria-valuemin="1"
        aria-valuemax="5"
        aria-label="Onboarding progress"
      >
        <div
          v-for="idx in 5"
          :key="idx"
          class="progress-seg"
          :class="{ active: idx <= step }"
        />
      </div>
    </header>

    <!-- Step 1: Welcome -->
    <section v-if="step === 1" key="step-1" class="step-body step-enter">
      <div class="step-top">
        <div class="welcome-head">
          <div class="emblem" aria-hidden="true">₱</div>
          <h1 class="heading-xl">Welcome to MaPera</h1>
          <p class="subtitle">
            Track daily pesos in a calm, offline ledger. Takes about
            <strong class="subtitle-strong">45 seconds</strong> — change anything later.
          </p>
        </div>

        <ul class="ui-card-flush ui-divider-list">
          <li class="promise-row">
            <span class="ui-icon-circle">
              <CategoryIcon name="shield" :size="18" />
            </span>
            <div class="promise-copy">
              <div class="promise-title">Offline &amp; private</div>
              <div class="promise-sub">
                Everything stays on your device. No bank logins, no account required.
              </div>
            </div>
          </li>
          <li class="promise-row">
            <span class="ui-icon-circle accent-circle">
              <CategoryIcon name="wallet" :size="18" />
            </span>
            <div class="promise-copy">
              <div class="promise-title">Built for daily pesos</div>
              <div class="promise-sub">
                Budget caps, savings streaks, credit cards, and PH fare discounts.
              </div>
            </div>
          </li>
          <li class="promise-row">
            <span class="ui-icon-circle">
              <CategoryIcon name="database" :size="18" />
            </span>
            <div class="promise-copy">
              <div class="promise-title">Your data, portable</div>
              <div class="promise-sub">
                Export encrypted backups or CSV spreadsheets anytime.
              </div>
            </div>
          </li>
        </ul>
      </div>

      <div class="step-actions">
        <button type="button" class="btn-primary" @click="step = 2">
          Get started
        </button>
        <div class="restore-hint">
          <span>Already have a backup?</span>
          <RouterLink to="/backup?from=onboarding" class="restore-link">
            Restore it
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- Step 2: Wallets -->
    <section v-else-if="step === 2" key="step-2" class="step-body step-enter">
      <div class="step-top">
        <div>
          <h1 class="heading-lg">Add your wallets</h1>
          <p class="step-blurb">
            Tap the wallets you use. Enter rough balances — ₱0 is fine if you want to start fresh.
          </p>
        </div>

        <div class="chip-wrap" role="group" aria-label="Quick-add wallets">
          <button
            v-for="p in PRESET_ACCOUNTS"
            :key="p.key"
            type="button"
            class="preset-chip"
            :aria-pressed="selectedPresets[p.key]"
            :style="
              selectedPresets[p.key]
                ? {
                    background: p.essence_color,
                    borderColor: p.essence_color,
                    color: essenceInk(p.essence_color),
                  }
                : undefined
            "
            @click="togglePreset(p.key)"
          >
            <CategoryIcon v-if="selectedPresets[p.key]" name="check" :size="14" />
            <span v-else class="chip-dot" :style="{ background: p.essence_color }" aria-hidden="true" />
            <span>{{ p.name }}</span>
          </button>

          <button type="button" class="custom-trigger" @click="openCustomWallet">
            <CategoryIcon name="plus" :size="14" />
            <span>Custom</span>
          </button>
        </div>

        <!-- Inline Custom Wallet Composer -->
        <div v-if="addingCustom" class="ui-card custom-composer">
          <div class="composer-head">
            <span class="composer-title">New custom wallet</span>
            <button type="button" class="composer-cancel" @click="cancelCustomWallet">
              Cancel
            </button>
          </div>

          <input
            v-model="customDraftName"
            type="text"
            class="text-input"
            placeholder="e.g. Seabank, Gotyme, Wallet"
            aria-label="Custom wallet name"
            @input="customError = null"
            @keyup.enter="saveCustomWallet"
          />

          <div class="type-row" role="group" aria-label="Wallet type">
            <button
              v-for="t in CUSTOM_TYPES"
              :key="t.value"
              type="button"
              class="type-pill"
              :class="{ active: customDraftType === t.value }"
              :aria-pressed="customDraftType === t.value"
              @click="customDraftType = t.value"
            >
              {{ t.label }}
            </button>
          </div>

          <div class="composer-foot">
            <div class="swatch-row" role="group" aria-label="Wallet color">
              <button
                v-for="color in essenceColors"
                :key="color"
                type="button"
                class="swatch"
                :class="{ active: customDraftColor === color }"
                :style="{ background: color }"
                :aria-label="`Pick color ${color}`"
                :aria-pressed="customDraftColor === color"
                @click="customDraftColor = color"
              />
            </div>

            <button type="button" class="composer-add" @click="saveCustomWallet">
              Add
            </button>
          </div>

          <p v-if="customError !== null" class="inline-error" role="alert">
            {{ customError }}
          </p>
        </div>

        <!-- Scrollable Wallet Balance Rows -->
        <div class="wallet-list mp-scroll">
          <div class="ui-card wallet-row">
            <div class="wallet-lead">
              <span
                class="wallet-badge"
                :style="{ background: '#1E3A6E', color: essenceInk('#1E3A6E') }"
                aria-hidden="true"
              >
                <CategoryIcon name="wallet" :size="17" />
              </span>
              <div class="wallet-copy">
                <div class="wallet-name">Cash</div>
                <div class="wallet-role">Spending</div>
              </div>
            </div>
            <label class="money-field">
              <span class="peso-prefix mono">₱</span>
              <input
                type="text"
                inputmode="decimal"
                class="money-input mono"
                :value="cashInput"
                placeholder="0"
                aria-label="Cash starting balance"
                @input="onCashBalanceInput"
              />
            </label>
          </div>

          <div v-for="p in selectedPresetList" :key="p.id" class="ui-card wallet-row">
            <div class="wallet-lead">
              <span
                class="wallet-badge"
                :style="{ background: p.essence_color, color: essenceInk(p.essence_color) }"
                aria-hidden="true"
              >
                <CategoryIcon :name="accountTypeIcon(p.type)" :size="17" />
              </span>
              <div class="wallet-copy">
                <div class="wallet-name">{{ p.name }}</div>
                <div class="wallet-role savings">{{ p.bucketLabel }}</div>
              </div>
            </div>
            <label class="money-field">
              <span class="peso-prefix mono">₱</span>
              <input
                type="text"
                inputmode="decimal"
                class="money-input mono"
                :value="presetInputs[p.key]"
                placeholder="0"
                :aria-label="`${p.name} starting balance`"
                @input="onPresetBalanceInput(p.key, $event)"
              />
            </label>
          </div>

          <div v-for="c in customWallets" :key="c.id" class="ui-card wallet-row">
            <div class="wallet-lead">
              <span
                class="wallet-badge"
                :style="{ background: c.essence_color, color: essenceInk(c.essence_color) }"
                aria-hidden="true"
              >
                <CategoryIcon :name="accountTypeIcon(c.type)" :size="17" />
              </span>
              <div class="wallet-copy">
                <div class="wallet-name">{{ c.name }}</div>
                <button
                  type="button"
                  class="remove-wallet-btn"
                  @click="removeCustomWallet(c.id)"
                >
                  Remove
                </button>
              </div>
            </div>
            <label class="money-field">
              <span class="peso-prefix mono">₱</span>
              <input
                type="text"
                inputmode="decimal"
                class="money-input mono"
                :value="c.input"
                placeholder="0"
                :aria-label="`${c.name} starting balance`"
                @input="onCustomBalanceInput(c, $event)"
              />
            </label>
          </div>

          <p class="wallet-footnote">
            Credit cards &amp; extra accounts can be added anytime in More.
          </p>
        </div>
      </div>

      <div class="step-actions">
        <p v-if="step2Error !== null" class="inline-error" role="alert">
          {{ step2Error }}
        </p>
        <div class="summary-strip">
          <span class="summary-strip-dim">
            {{ walletCount }} {{ walletCount === 1 ? 'wallet' : 'wallets' }} ready
          </span>
          <span class="amount">
            {{
              step2TotalCentavos === null
                ? '—'
                : step2TotalCentavos === 0
                  ? '₱0 (start fresh)'
                  : formatPeso(step2TotalCentavos)
            }}
          </span>
        </div>
        <button
          type="button"
          class="btn-primary"
          :disabled="savingStep2"
          @click="commitStep2"
        >
          {{
            savingStep2
              ? 'Saving…'
              : `Continue with ${walletCount} ${walletCount === 1 ? 'wallet' : 'wallets'}`
          }}
        </button>
      </div>
    </section>

    <!-- Step 3: Monthly Budget -->
    <section v-else-if="step === 3" key="step-3" class="step-body step-enter">
      <div class="step-top">
        <div>
          <h1 class="heading-lg">Set a monthly budget</h1>
          <p class="step-blurb">
            This powers your Budget donut and daily safe-spend guide. Optional — skip if you prefer tracking first.
          </p>
        </div>

        <div class="mode-toggle" role="tablist" aria-label="Budget setup mode">
          <button
            type="button"
            role="tab"
            class="mode-btn"
            :class="{ active: budgetMode === 'quick' }"
            :aria-selected="budgetMode === 'quick'"
            @click="switchBudgetMode('quick')"
          >
            Quick total
          </button>
          <button
            type="button"
            role="tab"
            class="mode-btn"
            :class="{ active: budgetMode === 'category' }"
            :aria-selected="budgetMode === 'category'"
            @click="switchBudgetMode('category')"
          >
            By category
          </button>
        </div>

        <div v-if="budgetMode === 'quick'" class="ui-card quick-card">
          <div class="quick-chips">
            <button
              v-for="val in QUICK_BUDGET_PESOS"
              :key="val"
              type="button"
              class="quick-chip mono"
              :class="{ active: quickTotalMatchesChip === val }"
              @click="selectQuickBudget(val)"
            >
              ₱{{ val / 1000 }}k
            </button>
          </div>

          <label class="quick-input-wrap">
            <span class="quick-peso mono">₱</span>
            <input
              type="text"
              inputmode="decimal"
              class="quick-input mono"
              :value="quickInput"
              placeholder="0"
              aria-label="Monthly budget total"
              @input="onQuickBudgetInput"
            />
          </label>

          <div class="split-block">
            <div class="split-bar" aria-hidden="true">
              <div
                class="bar-seg seg-food"
                :style="{ width: quickBarActive ? '50%' : '0%' }"
              />
              <div
                class="bar-seg seg-bills"
                :style="{ width: quickBarActive ? '30%' : '0%' }"
              />
              <div
                class="bar-seg seg-shop"
                :style="{ width: quickBarActive ? '20%' : '0%' }"
              />
            </div>

            <div class="split-legend">
              <div>
                <div class="legend-label">
                  <span class="legend-dot seg-food" aria-hidden="true" />
                  <span>Food</span>
                </div>
                <div class="legend-val amount">
                  {{ formatPeso(quickSplit[0]?.amount ?? 0) }}
                </div>
              </div>
              <div>
                <div class="legend-label">
                  <span class="legend-dot seg-bills" aria-hidden="true" />
                  <span>Bills</span>
                </div>
                <div class="legend-val amount">
                  {{ formatPeso(quickSplit[1]?.amount ?? 0) }}
                </div>
              </div>
              <div>
                <div class="legend-label">
                  <span class="legend-dot seg-shop" aria-hidden="true" />
                  <span>Shopping</span>
                </div>
                <div class="legend-val amount">
                  {{ formatPeso(quickSplit[2]?.amount ?? 0) }}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div v-else class="ui-card cat-card mp-scroll">
          <div v-for="cat in expenseCategories" :key="cat.id" class="cat-row">
            <span class="cat-lead">
              <span class="ui-icon-circle cat-icon">
                <CategoryIcon :name="cat.icon" :size="16" />
              </span>
              <span class="cat-name">{{ cat.name }}</span>
            </span>
            <label class="money-field">
              <span class="peso-prefix mono">₱</span>
              <input
                type="text"
                inputmode="decimal"
                class="money-input mono"
                :value="categoryInputs[cat.id] ?? ''"
                placeholder="0"
                :aria-label="`${cat.name} cap`"
                @input="onCategoryCapInput(cat.id, $event)"
              />
            </label>
          </div>
        </div>

        <div class="safe-pill">
          <span class="safe-pill-label">
            Safe spend ({{ daysLeft }} {{ daysLeft === 1 ? 'day' : 'days' }} left)
          </span>
          <span class="safe-pill-val amount">
            {{ safeSpendPerDay !== null ? `${formatPeso(safeSpendPerDay)}/day` : '—' }}
          </span>
        </div>
      </div>

      <div class="step-actions">
        <p v-if="step3Error !== null" class="inline-error" role="alert">
          {{ step3Error }}
        </p>
        <button
          type="button"
          class="btn-primary"
          :disabled="savingStep3"
          @click="saveBudgetAndContinue"
        >
          {{ savingStep3 ? 'Saving…' : 'Save budget & continue' }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          :disabled="savingStep3"
          @click="skipCapsAndContinue"
        >
          Skip — I’ll set caps later
        </button>
      </div>
    </section>

    <!-- Step 4: Hub Practice -->
    <section v-else-if="step === 4" key="step-4" class="step-body step-enter">
      <div class="step-top">
        <div>
          <h1 class="heading-lg">One button does it all</h1>
          <p class="step-blurb">
            No crowded tab bar. Try both gestures on the practice Hub below.
          </p>
        </div>

        <ul class="ui-card-flush ui-divider-list">
          <li class="check-row">
            <div class="check-copy">
              <div class="check-title">Tap &rarr; Log Entry</div>
              <div class="check-sub">Add an expense, income, or saving in 2 taps.</div>
            </div>
            <span class="check-badge" :class="{ done: hubTapped }" aria-hidden="true">
              <CategoryIcon v-if="hubTapped" name="check" :size="14" />
              <span v-else>1</span>
            </span>
          </li>
          <li class="check-row">
            <div class="check-copy">
              <div class="check-title">Hold &rarr; Navigation Hub</div>
              <div class="check-sub">Switch to Budget, Savings, Stats, or More.</div>
            </div>
            <span class="check-badge" :class="{ done: hubHeld }" aria-hidden="true">
              <CategoryIcon v-if="hubHeld" name="check" :size="14" />
              <span v-else>2</span>
            </span>
          </li>
        </ul>

        <HubTutorialCard
          :tapped="hubTapped"
          :held="hubHeld"
          @tapped="hubTapped = true"
          @held="hubHeld = true"
        />
      </div>

      <div class="step-actions">
        <button type="button" class="btn-primary" @click="step = 5">
          {{ hubTapped && hubHeld ? 'Nice — continue' : 'Continue' }}
        </button>
      </div>
    </section>

    <!-- Step 5: Ready, Appearance & Optional PIN -->
    <section v-else key="step-5" class="step-body step-enter">
      <div class="step-top">
        <div>
          <h1 class="heading-lg">You’re ready to track</h1>
          <p class="step-blurb">
            Everything below can be adjusted anytime inside More.
          </p>
        </div>

        <div class="hero-summary">
          <div class="hero-grid">
            <div>
              <div class="hero-label">Starting balance</div>
              <div class="hero-val-accent amount">
                {{ formatPeso(totalStartingBalance) }}
              </div>
            </div>
            <div>
              <div class="hero-label">Monthly budget</div>
              <div class="hero-val amount">
                {{ totalLiveMonthCap > 0 ? formatPeso(totalLiveMonthCap) : 'None yet' }}
              </div>
            </div>
          </div>
          <div class="hero-foot">
            <span>
              {{ activeAccounts.length }}
              {{ activeAccounts.length === 1 ? 'wallet' : 'wallets' }} set up
            </span>
            <span>Stored locally</span>
          </div>
        </div>

        <div class="ui-card theme-card">
          <div class="theme-lead">
            <span class="theme-icon">
              <CategoryIcon name="sun" :size="17" />
            </span>
            <span class="theme-title">Appearance</span>
          </div>
          <div class="theme-pills" role="group" aria-label="Appearance">
            <button
              v-for="opt in THEME_OPTIONS"
              :key="opt.value"
              type="button"
              class="theme-pill"
              :class="{ active: theme.preference === opt.value }"
              :aria-pressed="theme.preference === opt.value"
              @click="theme.setPreference(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <button type="button" class="ui-card pin-row" @click="openPinSheet">
          <span class="pin-lead">
            <span class="ui-icon-circle" :class="{ 'pin-enabled': lock.enabled }">
              <CategoryIcon :name="lock.enabled ? 'check' : 'lock'" :size="17" />
            </span>
            <span class="pin-copy">
              <span class="pin-title">PIN &amp; biometric lock</span>
              <span class="pin-sub">
                {{ lock.enabled ? 'Enabled (opt-in)' : 'Optional · encrypts your ledger' }}
              </span>
            </span>
          </span>
          <span class="pin-action" :class="{ enabled: lock.enabled }">
            {{ lock.enabled ? 'Change' : 'Set up' }}
          </span>
        </button>
      </div>

      <div class="step-actions">
        <button type="button" class="btn-primary" @click="finishOnboarding">
          Open Budget Home
        </button>
      </div>
    </section>

    <Transition name="sheet">
      <PinSheet
        v-if="pinSheetOpen"
        :key="lock.enabled ? 'change' : 'set'"
        :mode="lock.enabled ? 'change' : 'set'"
        :title="lock.enabled ? 'Change PIN' : 'Turn on app lock'"
        :busy="lock.busy || lock.throttled"
        :error="pinSheetError"
        @done="onPinDone"
        @close="pinSheetOpen = false"
      />
    </Transition>
  </main>
</template>

<style scoped>
.screen {
  max-width: 480px;
  min-height: calc(100dvh - var(--safe-top) - var(--safe-bottom));
  margin: 0 auto;
  padding: 8px 16px 24px;
  display: flex;
  flex-direction: column;
}

.chrome {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 10px;
}

.chrome-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
}

.chrome-back,
.chrome-skip {
  min-height: 44px;
  min-width: 44px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-sm);
  font-weight: 700;
  border-radius: 10px;
}

.chrome-back {
  color: var(--color-primary);
  padding: 0 8px 0 4px;
  margin-left: -4px;
}

.chrome-back.hidden {
  visibility: hidden;
  pointer-events: none;
}

.chrome-skip {
  color: var(--color-textDim);
  padding: 0 8px;
  margin-right: -8px;
  justify-content: flex-end;
}

.step-label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}

.progress-track {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}

.progress-seg {
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--color-border);
  transition: background-color 200ms var(--ease-standard);
}

.progress-seg.active {
  background: var(--color-primary);
}

.step-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  padding-top: 6px;
}

.step-enter {
  animation: stepSlideIn 220ms var(--ease-standard);
}

@keyframes stepSlideIn {
  from {
    opacity: 0;
    transform: translateY(7px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.step-top {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.step-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 4px;
}

.welcome-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
  padding-top: 8px;
}

.emblem {
  width: 64px;
  height: 64px;
  border-radius: 16px;
  background: #1E3A6E;
  border: 2.5px solid #F6B51E;
  color: #F6B51E;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 26px;
  font-weight: 800;
}

.heading-xl {
  margin: 0;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.025em;
  line-height: 1.2;
}

.heading-lg {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.25;
}

.subtitle {
  margin: 0;
  font-size: var(--text-base);
  line-height: 1.5;
  color: var(--color-textDim);
}

.subtitle-strong {
  color: var(--color-text);
  font-weight: 700;
}

.step-blurb {
  margin: 4px 0 0;
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--color-textDim);
}

.promise-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 13px 0;
}

.accent-circle {
  background: var(--surface-accent-tint);
  color: var(--color-accentText);
}

.promise-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.promise-title {
  font-size: var(--text-base);
  font-weight: 700;
  color: var(--color-text);
}

.promise-sub {
  font-size: var(--text-sm);
  line-height: 1.45;
  color: var(--color-textDim);
}

.btn-primary {
  width: 100%;
  min-height: 46px;
  border-radius: 12px;
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
  transition:
    transform var(--dur-press) var(--ease-standard),
    opacity 120ms ease;
}

.btn-primary:active:not(:disabled) {
  transform: scale(0.985);
}

.btn-primary:disabled {
  opacity: 0.5;
}

.btn-secondary {
  width: 100%;
  min-height: 44px;
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  font-size: var(--text-sm);
  font-weight: 600;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color 120ms ease;
}

.btn-secondary:active:not(:disabled) {
  transform: scale(0.985);
}

.btn-secondary:disabled {
  opacity: 0.5;
}

.restore-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.restore-link {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  padding: 0 6px;
  font-weight: 700;
  color: var(--color-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
}

/* Step 2 */
.chip-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.preset-chip {
  min-height: 44px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  background: var(--surface-card);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-sm);
  font-weight: 700;
  transition:
    background-color 140ms ease,
    border-color 140ms ease,
    color 140ms ease;
}

.chip-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}

.custom-trigger {
  min-height: 44px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-primary);
  border: 1px dashed var(--color-border);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-sm);
  font-weight: 700;
}

.custom-composer {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--color-border);
}

.composer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.composer-title {
  font-size: var(--text-sm);
  font-weight: 700;
}

.composer-cancel {
  min-height: 44px;
  min-width: 44px;
  padding: 0 8px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}

.text-input {
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--surface-canvas);
  color: var(--color-text);
  font: inherit;
  font-size: 16px;
}

.type-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.type-pill {
  min-height: 44px;
  min-width: 44px;
  padding: 0 10px;
  border-radius: 10px;
  background: var(--surface-subtle);
  color: var(--color-textDim);
  font-size: 12px;
  font-weight: 600;
}

.type-pill.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.swatch-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.swatch {
  width: 28px;
  height: 28px;
  min-width: 28px;
  min-height: 28px;
  padding: 0;
  border-radius: 50%;
  position: relative;
}

.swatch::after {
  content: '';
  position: absolute;
  inset: -8px;
}

.swatch.active {
  outline: 2px solid var(--color-text);
  outline-offset: 2px;
}

.composer-add {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 10px;
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-sm);
  font-weight: 700;
}

.wallet-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 296px;
}

.wallet-row {
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.wallet-lead {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.wallet-badge {
  width: 36px;
  height: 36px;
  border-radius: 11px;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.wallet-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.wallet-name {
  font-size: var(--text-base);
  font-weight: 700;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wallet-role {
  font-size: 12px;
  color: var(--color-textDim);
}

.wallet-role.savings {
  color: var(--color-success);
  font-weight: 600;
}

.remove-wallet-btn {
  min-height: 44px;
  min-width: 44px;
  padding: 0;
  margin: -10px 0 -12px;
  text-align: left;
  justify-content: flex-start;
  display: inline-flex;
  align-items: center;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-textDim);
  text-decoration: underline;
}

.money-field {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
}

.peso-prefix {
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-textDim);
}

.money-input {
  width: 104px;
  min-height: 44px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--surface-canvas);
  color: var(--color-text);
  font-size: 16px;
  font-weight: 700;
  text-align: right;
}

.wallet-footnote {
  margin: 2px 0;
  text-align: center;
  font-size: 12px;
  color: var(--color-textDim);
}

.summary-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px;
  font-size: var(--text-sm);
}

.summary-strip-dim {
  color: var(--color-textDim);
}

.inline-error {
  margin: 0;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--surface-danger-tint);
  color: var(--color-danger);
  font-size: 12px;
  font-weight: 600;
}

/* Step 3 */
.mode-toggle {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 4px;
  padding: 4px;
  border-radius: var(--radius-tile);
  background: var(--surface-subtle);
}

.mode-btn {
  min-height: 44px;
  border-radius: 10px;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-textDim);
  transition:
    background-color 140ms ease,
    color 140ms ease;
}

.mode-btn.active {
  background: var(--surface-card);
  color: var(--color-text);
  box-shadow: var(--shadow-card);
}

.quick-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  border: 1px solid var(--color-border);
}

.quick-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.quick-chip {
  min-height: 44px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: 12px;
  font-weight: 700;
}

.quick-chip.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.quick-input-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.quick-peso {
  font-size: 20px;
  font-weight: 800;
  color: var(--color-accentText);
}

.quick-input {
  width: 100%;
  min-height: 46px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--surface-canvas);
  color: var(--color-text);
  font-size: 18px;
  font-weight: 800;
}

.split-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 2px;
}

.split-bar {
  height: 10px;
  width: 100%;
  border-radius: var(--radius-pill);
  overflow: hidden;
  display: flex;
  background: var(--surface-subtle);
}

.bar-seg {
  height: 100%;
  transition: width 320ms var(--ease-standard);
}

.seg-food {
  background: var(--color-primary);
}

.seg-bills {
  background: var(--color-chartMuted);
}

.seg-shop {
  background: var(--color-accent);
}

.split-legend {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.legend-label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--color-textDim);
}

.legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}

.legend-val {
  margin-top: 2px;
  font-size: 12px;
  color: var(--color-text);
}

.cat-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 256px;
  padding: 12px;
  border: 1px solid var(--color-border);
}

.cat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.cat-lead {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.cat-icon {
  width: 32px;
  height: 32px;
}

.cat-name {
  font-size: var(--text-sm);
  font-weight: 700;
}

.safe-pill {
  padding: 12px 14px;
  border-radius: var(--radius-tile);
  background: var(--surface-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-sm);
}

.safe-pill-label {
  color: var(--color-textDim);
}

.safe-pill-val {
  color: var(--color-primary);
}

/* Step 4 */
.check-row {
  padding: 12px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.check-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.check-title {
  font-size: var(--text-sm);
  font-weight: 700;
}

.check-sub {
  font-size: 12px;
  color: var(--color-textDim);
}

.check-badge {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--surface-subtle);
  color: var(--color-textDim);
  font-size: 12px;
  font-weight: 700;
}

.check-badge.done {
  background: var(--color-success);
  color: #FFFFFF;
}

/* Step 5 */
.hero-summary {
  padding: 16px;
  border-radius: var(--radius-card);
  background: var(--hero-bg);
  border: var(--hero-border);
  color: #FCFCFD;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hero-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}

.hero-label {
  font-size: 12px;
  color: rgba(248, 250, 252, 0.75);
}

.hero-val-accent {
  margin-top: 2px;
  font-size: 20px;
  color: #FFC93E;
}

.hero-val {
  margin-top: 2px;
  font-size: 20px;
  color: #FCFCFD;
}

.hero-foot {
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.16);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: rgba(248, 250, 252, 0.8);
}

.theme-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--color-border);
}

.theme-lead {
  display: flex;
  align-items: center;
  gap: 8px;
}

.theme-icon {
  color: var(--color-primary);
  display: inline-flex;
}

.theme-title {
  font-size: var(--text-sm);
  font-weight: 700;
}

.theme-pills {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
}

.theme-pill {
  min-height: 44px;
  min-width: 44px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  font-size: 12px;
  font-weight: 600;
  color: var(--color-textDim);
}

.theme-pill.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
}

.pin-row {
  width: 100%;
  padding: 12px 14px;
  border: 1px solid var(--color-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  text-align: left;
}

.pin-lead {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.pin-enabled {
  background: var(--surface-success-tint);
  color: var(--color-success);
}

.pin-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pin-title {
  font-size: var(--text-sm);
  font-weight: 700;
}

.pin-sub {
  font-size: 12px;
  color: var(--color-textDim);
}

.pin-action {
  flex: none;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-primary);
}

.pin-action.enabled {
  color: var(--color-success);
}

@media (prefers-reduced-motion: reduce) {
  .step-enter {
    animation: none !important;
    transform: none !important;
  }

  .progress-seg,
  .bar-seg,
  .btn-primary,
  .btn-secondary,
  .preset-chip,
  .mode-btn {
    transition-duration: 120ms !important;
  }

  .btn-primary:active:not(:disabled),
  .btn-secondary:active:not(:disabled) {
    transform: none !important;
  }
}
</style>
