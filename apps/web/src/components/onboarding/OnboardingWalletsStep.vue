<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { normalizeAccountName } from '../../db/repositories/accountsRepo';
import { essenceGradient, essenceInk, sheenVars } from '../../theme/essence';
import { essenceColors } from '../../theme/tokens';
import { formatPesoCompact as formatPeso } from '../../utils/money';
import { applyMoneyInputEvent } from '../../utils/moneyInput';
import CategoryIcon from '../CategoryIcon.vue';
import OnboardingCardSheet from './OnboardingCardSheet.vue';
import {
  CUSTOM_TYPES,
  PRESET_ACCOUNTS,
  accountTypeIcon,
  type CreditCardDraft,
  type CustomWalletDraft,
  type PresetKey,
} from './types';

const props = defineProps<{
  cashInput: string;
  selectedPresets: Record<PresetKey, boolean>;
  presetInputs: Record<PresetKey, string>;
  customWallets: CustomWalletDraft[];
  creditCards: CreditCardDraft[];
  addingCustom: boolean;
  walletCount: number;
  totalCentavos: number | null;
  error: string | null;
  saving: boolean;
  existingAccountNames: ReadonlySet<string>;
}>();

const emit = defineEmits<{
  'update:cashInput': [value: string];
  'toggle-preset': [key: PresetKey];
  'update:presetInput': [key: PresetKey, value: string];
  'update:addingCustom': [value: boolean];
  'add-custom': [wallet: CustomWalletDraft];
  'remove-custom': [id: string];
  'update:customInput': [id: string, value: string];
  'add-card': [card: CreditCardDraft];
  'remove-card': [id: string];
  continue: [];
}>();

const customDraftName = ref('');
const customDraftType = ref<CustomWalletDraft['type']>('ewallet');
const customDraftColor = ref<string>(essenceColors[5]);
const customError = ref<string | null>(null);
const cardSheetOpen = ref(false);

const selectedPresetList = computed(() =>
  PRESET_ACCOUNTS.filter((p) => props.selectedPresets[p.key]),
);

const unitSingular = computed(() => (props.creditCards.length > 0 ? 'account' : 'wallet'));
const unitPlural = computed(() => (props.creditCards.length > 0 ? 'accounts' : 'wallets'));

watch(
  () => props.addingCustom,
  (isOpen) => {
    if (!isOpen) customError.value = null;
  },
);

function openCustomWallet(): void {
  customDraftName.value = '';
  customDraftType.value = 'ewallet';
  customDraftColor.value = essenceColors[5];
  customError.value = null;
  emit('update:addingCustom', true);
}

function cancelCustomWallet(): void {
  customError.value = null;
  emit('update:addingCustom', false);
}

function isDuplicateWalletName(candidateName: string): boolean {
  const normalized = normalizeAccountName(candidateName);
  if (normalized === '') return false;

  const taken = new Set<string>([
    normalizeAccountName('Cash'),
    ...PRESET_ACCOUNTS.map((p) => normalizeAccountName(p.name)),
    ...props.customWallets.map((c) => normalizeAccountName(c.name)),
    ...props.creditCards.map((c) => normalizeAccountName(c.name)),
    ...props.existingAccountNames,
  ]);
  return taken.has(normalized);
}

function onAddCard(card: CreditCardDraft): void {
  emit('add-card', card);
  cardSheetOpen.value = false;
}

function cardRowStyle(card: CreditCardDraft): Record<string, string> {
  return {
    background: essenceGradient(card.essence_color),
    color: essenceInk(card.essence_color),
    ...sheenVars(card.sheen_color),
  };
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

  emit('add-custom', {
    id: `acc-${crypto.randomUUID()}`,
    name: trimmed,
    type: customDraftType.value,
    essence_color: customDraftColor.value,
    input: '',
  });
  customError.value = null;
  emit('update:addingCustom', false);
}

function onCashBalanceInput(e: Event): void {
  emit('update:cashInput', applyMoneyInputEvent(e, props.cashInput, { allowNegative: false }));
}

function onPresetBalanceInput(key: PresetKey, e: Event): void {
  emit(
    'update:presetInput',
    key,
    applyMoneyInputEvent(e, props.presetInputs[key], { allowNegative: false }),
  );
}

function onCustomBalanceInput(wallet: CustomWalletDraft, e: Event): void {
  emit(
    'update:customInput',
    wallet.id,
    applyMoneyInputEvent(e, wallet.input, { allowNegative: false }),
  );
}
</script>

<template>
  <section class="step-body step-enter">
    <div class="step-top">
      <div>
        <h1 class="heading-lg">Add your wallets</h1>
        <p class="step-blurb">
          Tap the wallets you use. Enter rough balances. ₱0 is fine to start.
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
          @click="$emit('toggle-preset', p.key)"
        >
          <CategoryIcon v-if="selectedPresets[p.key]" name="check" :size="14" />
          <span v-else class="chip-dot" :style="{ background: p.essence_color }" aria-hidden="true" />
          <span>{{ p.name }}</span>
        </button>

        <button type="button" class="custom-trigger" @click="openCustomWallet">
          <CategoryIcon name="plus" :size="14" />
          <span>Custom</span>
        </button>

        <button type="button" class="card-trigger" @click="cardSheetOpen = true">
          <CategoryIcon name="card" :size="14" />
          <span>+ Card</span>
        </button>
      </div>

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
                @click="$emit('remove-custom', c.id)"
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

        <div
          v-for="card in creditCards"
          :key="card.id"
          class="card-row ui-sheen"
          :style="cardRowStyle(card)"
        >
          <div class="card-row-copy">
            <div class="card-row-head">
              <span class="card-sheen-dot" :style="{ background: card.sheen_color }" aria-hidden="true" />
              <span class="card-row-name">{{ card.name }}</span>
            </div>
            <div class="card-row-sub">
              {{ card.credit_limit ? `Limit ${formatPeso(card.credit_limit)} · ` : '' }}{{ card.summary }}
            </div>
          </div>
          <button
            type="button"
            class="remove-card-btn"
            @click="$emit('remove-card', card.id)"
          >
            Remove
          </button>
        </div>

        <p class="wallet-footnote">
          Add credit cards, rewards, or extra accounts in Accounts later.
        </p>
      </div>
    </div>

    <div class="step-actions">
      <p v-if="error !== null" class="inline-error" role="alert">
        {{ error }}
      </p>
      <div class="summary-strip">
        <span class="summary-strip-dim">
          {{ walletCount }} {{ walletCount === 1 ? unitSingular : unitPlural }} ready
        </span>
        <span class="amount">
          {{
            totalCentavos === null
              ? '—'
              : totalCentavos === 0
                ? '₱0 (start fresh)'
                : formatPeso(totalCentavos)
          }}
        </span>
      </div>
      <button
        type="button"
        class="btn-primary"
        :disabled="saving"
        @click="$emit('continue')"
      >
        {{
          saving
            ? 'Saving…'
            : `Continue with ${walletCount} ${walletCount === 1 ? unitSingular : unitPlural}`
        }}
      </button>
    </div>

    <Transition name="sheet">
      <OnboardingCardSheet
        v-if="cardSheetOpen"
        :is-duplicate-name="isDuplicateWalletName"
        @add="onAddCard"
        @close="cardSheetOpen = false"
      />
    </Transition>
  </section>
</template>

<style scoped>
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

.heading-lg {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.25;
}

.step-blurb {
  margin: 4px 0 0;
  font-size: var(--text-sm);
  line-height: 1.5;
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

.card-trigger {
  min-height: 44px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  background: var(--surface-accent-tint);
  color: var(--color-accentText);
  border: 1px dashed var(--color-accent);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--text-sm);
  font-weight: 700;
}

.card-row {
  padding: 12px 14px;
  border-radius: var(--radius-tile);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.card-row-copy,
.remove-card-btn {
  position: relative;
  z-index: 1;
}

.card-row-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.card-row-head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.card-sheen-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex: none;
}

.card-row-name {
  font-size: var(--text-base);
  font-weight: 800;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-row-sub {
  font-size: 12px;
  opacity: 0.85;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.remove-card-btn {
  min-height: 44px;
  padding: 0 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.16);
  color: inherit;
  font-size: 12px;
  font-weight: 700;
  flex: none;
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
  flex-wrap: wrap;
  gap: 8px;
}

.swatch-row {
  display: grid;
  grid-template-columns: repeat(6, 28px);
  gap: 8px;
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

@media (prefers-reduced-motion: reduce) {
  .step-enter {
    animation: none !important;
    transform: none !important;
  }

  .btn-primary,
  .preset-chip {
    transition-duration: 120ms !important;
  }

  .btn-primary:active:not(:disabled) {
    transform: none !important;
  }
}
</style>
