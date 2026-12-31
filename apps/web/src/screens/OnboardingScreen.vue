<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import CategoryIcon from '../components/CategoryIcon.vue';
import PinSheet from '../components/PinSheet.vue';
import OnboardingBudgetStep from '../components/onboarding/OnboardingBudgetStep.vue';
import OnboardingFinishStep from '../components/onboarding/OnboardingFinishStep.vue';
import OnboardingHubStep from '../components/onboarding/OnboardingHubStep.vue';
import OnboardingWalletsStep from '../components/onboarding/OnboardingWalletsStep.vue';
import OnboardingWelcomeStep from '../components/onboarding/OnboardingWelcomeStep.vue';
import {
  PRESET_ACCOUNTS,
  type CreditCardDraft,
  type CustomWalletDraft,
  type PresetKey,
} from '../components/onboarding/types';
import { registerDismiss } from '../composables/useSheetGuard';
import { normalizeAccountName } from '../db/repositories/accountsRepo';
import type { Account } from '../db/repositories/types';
import { formatCooldown } from '../domain/lock';
import { parsePesoInputToCentavos, splitStarterBudget } from '../domain/onboarding';
import { daysLeftInMonth } from '../domain/split';
import { useLedgerStore } from '../stores/ledger';
import { useLockStore } from '../stores/lock';
import { useNavStore } from '../stores/nav';
import { useOnboardingStore } from '../stores/onboarding';
import { useThemeStore } from '../stores/theme';
import { formatCentavosForInput } from '../utils/moneyInput';

const router = useRouter();
const store = useLedgerStore();
const lock = useLockStore();
const nav = useNavStore();
const theme = useThemeStore();
const onboarding = useOnboardingStore();

const step = ref(1);
const hydratedFromStore = ref(false);

const cashInput = ref('');
const selectedPresets = ref<Record<PresetKey, boolean>>({
  gcash: false,
  maya: false,
  bank: false,
  mp2: false,
});
const presetInputs = ref<Record<PresetKey, string>>({
  gcash: '',
  maya: '',
  bank: '',
  mp2: '',
});
const customWallets = ref<CustomWalletDraft[]>([]);
const creditCards = ref<CreditCardDraft[]>([]);
const addingCustom = ref(false);
const step2Error = ref<string | null>(null);
const savingStep2 = ref(false);
const savedAccountIdsInSession = ref<Set<string>>(new Set());

const budgetMode = ref<'quick' | 'category'>('quick');
const quickInput = ref('15,000');
const categoryInputs = ref<Record<string, string>>({});
const categoryEditedManually = ref(false);
const step3Error = ref<string | null>(null);
const savingStep3 = ref(false);
const savedCapCategoriesInSession = ref<Set<string>>(new Set());

const hubTapped = ref(false);
const hubHeld = ref(false);

const pinSheetOpen = ref(false);

function parseOptionalBalance(raw: string): number | null {
  if (raw.trim() === '') return 0;
  return parsePesoInputToCentavos(raw);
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

onMounted(async () => {
  nav.hydrate();
  await store.ensureLoaded();
  hydrateInitialDrafts();
});

let unregisterStepDismiss: (() => void) | null = null;

watch(
  [step, addingCustom],
  ([curStep, isAdding]) => {
    unregisterStepDismiss?.();
    unregisterStepDismiss = null;
    if (curStep > 1 || isAdding) {
      unregisterStepDismiss = registerDismiss(() => {
        if (addingCustom.value) {
          addingCustom.value = false;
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
  step.value -= 1;
}

function skipOnboarding(): void {
  onboarding.skip();
  void router.replace('/');
}

const activeAccounts = computed(() => store.accounts.filter((a) => !a.archived));
const existingAccountNames = computed(
  () => new Set(activeAccounts.value.map((a) => normalizeAccountName(a.name))),
);

const selectedPresetList = computed(() =>
  PRESET_ACCOUNTS.filter((p) => selectedPresets.value[p.key]),
);

const walletCount = computed(
  () => 1 + selectedPresetList.value.length + customWallets.value.length + creditCards.value.length,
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

function togglePreset(key: PresetKey): void {
  selectedPresets.value[key] = !selectedPresets.value[key];
  step2Error.value = null;
}

function onCashInputUpdate(val: string): void {
  step2Error.value = null;
  cashInput.value = val;
}

function onPresetInputUpdate(key: PresetKey, val: string): void {
  step2Error.value = null;
  presetInputs.value[key] = val;
}

function addCustomWallet(wallet: CustomWalletDraft): void {
  customWallets.value.push(wallet);
  step2Error.value = null;
}

function removeCustomWallet(id: string): void {
  customWallets.value = customWallets.value.filter((c) => c.id !== id);
  step2Error.value = null;
}

function addCreditCard(card: CreditCardDraft): void {
  creditCards.value.push(card);
  step2Error.value = null;
}

function removeCreditCard(id: string): void {
  creditCards.value = creditCards.value.filter((c) => c.id !== id);
  step2Error.value = null;
}

function onCustomInputUpdate(id: string, val: string): void {
  step2Error.value = null;
  const target = customWallets.value.find((c) => c.id === id);
  if (target) target.input = val;
}

function buildAccountRecord(id: string, defaults: Omit<Account, 'id'>): Account {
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
      sheen_color: null,
      reward_config: null,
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
        sheen_color: null,
        reward_config: null,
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
        sheen_color: null,
        reward_config: null,
      }),
    );
  }

  for (const card of creditCards.value) {
    toSave.push(
      buildAccountRecord(card.id, {
        name: card.name,
        type: 'credit_card',
        starting_balance: 0,
        essence_color: card.essence_color,
        archived: false,
        credit_limit: card.credit_limit,
        statement_day: null,
        due_day: null,
        points_rate: card.points_rate,
        sheen_color: card.sheen_color,
        reward_config: card.reward_config,
      }),
    );
  }

  const activeIds = new Set(toSave.map((a) => a.id));
  const toArchive = [...savedAccountIdsInSession.value].filter((id) => !activeIds.has(id));

  savingStep2.value = true;
  try {
    await store.saveAccountsBatch(toSave, toArchive);
    for (const id of toArchive) {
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

const expenseCategories = computed(() => store.categories.filter((c) => c.kind === 'expense'));

const quickCentavos = computed<number | null>(() => {
  if (quickInput.value.trim() === '') return 0;
  return parsePesoInputToCentavos(quickInput.value);
});

const quickSplit = computed(() => splitStarterBudget(quickCentavos.value ?? 0));

function selectQuickBudget(pesos: number): void {
  step3Error.value = null;
  quickInput.value = formatCentavosForInput(pesos * 100);
}

function onQuickInputUpdate(val: string): void {
  step3Error.value = null;
  quickInput.value = val;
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

function onCategoryCapUpdate(catId: string, val: string): void {
  step3Error.value = null;
  categoryEditedManually.value = true;
  categoryInputs.value[catId] = val;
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
    const batch = [
      ...toClear.map((categoryId) => ({ categoryId, capCentavos: 0 })),
      ...[...targetCaps.entries()].map(([categoryId, capCentavos]) => ({
        categoryId,
        capCentavos,
      })),
    ];
    await store.setCapsBatch(batch, store.liveMonth);
    for (const id of toClear) {
      savedCapCategoriesInSession.value.delete(id);
    }
    for (const catId of targetCaps.keys()) {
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
    const toClear = [...savedCapCategoriesInSession.value].map((categoryId) => ({
      categoryId,
      capCentavos: 0,
    }));
    await store.setCapsBatch(toClear, store.liveMonth);
    savedCapCategoriesInSession.value.clear();
    step.value = 4;
  } finally {
    savingStep3.value = false;
  }
}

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
          <CategoryIcon name="arrow-left" :size="16" />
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

    <OnboardingWelcomeStep
      v-if="step === 1"
      key="step-1"
      @start="step = 2"
    />

    <OnboardingWalletsStep
      v-else-if="step === 2"
      key="step-2"
      :cash-input="cashInput"
      :selected-presets="selectedPresets"
      :preset-inputs="presetInputs"
      :custom-wallets="customWallets"
      :credit-cards="creditCards"
      :adding-custom="addingCustom"
      :wallet-count="walletCount"
      :total-centavos="step2TotalCentavos"
      :error="step2Error"
      :saving="savingStep2"
      :existing-account-names="existingAccountNames"
      @update:cash-input="onCashInputUpdate"
      @toggle-preset="togglePreset"
      @update:preset-input="onPresetInputUpdate"
      @update:adding-custom="addingCustom = $event"
      @add-custom="addCustomWallet"
      @remove-custom="removeCustomWallet"
      @update:custom-input="onCustomInputUpdate"
      @add-card="addCreditCard"
      @remove-card="removeCreditCard"
      @continue="commitStep2"
    />

    <OnboardingBudgetStep
      v-else-if="step === 3"
      key="step-3"
      :budget-mode="budgetMode"
      :quick-input="quickInput"
      :category-inputs="categoryInputs"
      :expense-categories="expenseCategories"
      :days-left="daysLeft"
      :safe-spend-per-day="safeSpendPerDay"
      :error="step3Error"
      :saving="savingStep3"
      @switch-mode="switchBudgetMode"
      @select-quick="selectQuickBudget"
      @update:quick-input="onQuickInputUpdate"
      @update:category-cap="onCategoryCapUpdate"
      @save="saveBudgetAndContinue"
      @skip="skipCapsAndContinue"
    />

    <OnboardingHubStep
      v-else-if="step === 4"
      key="step-4"
      :hub-tapped="hubTapped"
      :hub-held="hubHeld"
      @tapped="hubTapped = true"
      @held="hubHeld = true"
      @continue="step = 5"
    />

    <OnboardingFinishStep
      v-else
      key="step-5"
      :total-starting-balance="totalStartingBalance"
      :total-live-month-cap="totalLiveMonthCap"
      :active-wallet-count="activeAccounts.length"
      :hold-shortcut-label="nav.holdOption.label"
      :theme-preference="theme.preference"
      :lock-enabled="lock.enabled"
      @select-theme="theme.setPreference($event)"
      @open-pin="openPinSheet"
      @finish="finishOnboarding"
    />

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

@media (prefers-reduced-motion: reduce) {
  .progress-seg {
    transition-duration: 120ms !important;
  }
}
</style>