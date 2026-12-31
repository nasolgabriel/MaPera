<script setup lang="ts">
import { computed, ref } from 'vue';
import { CARD_REWARD_PRESETS } from '../../data/cardRewardPresets';
import { normalizeAccountName } from '../../db/repositories/accountsRepo';
import { parsePesoInputToCentavos } from '../../domain/onboarding';
import { serializeRewardConfig } from '../../domain/rewards';
import { essenceGradient, essenceInk, sheenVars } from '../../theme/essence';
import { essenceColors, sheenColors } from '../../theme/tokens';
import { applyMoneyInputEvent } from '../../utils/moneyInput';
import BaseSheet from '../BaseSheet.vue';
import CategoryIcon from '../CategoryIcon.vue';
import type { CreditCardDraft } from './types';

const CARD_QUICK_PRESETS = CARD_REWARD_PRESETS.slice(0, 6);

const props = defineProps<{
  isDuplicateName: (name: string) => boolean;
}>();

const emit = defineEmits<{
  add: [card: CreditCardDraft];
  close: [];
}>();

const firstPreset = CARD_QUICK_PRESETS[0] ?? null;

const cardDraftPresetId = ref<string | null>(firstPreset?.id ?? null);
const cardDraftName = ref(firstPreset?.label ?? '');
const cardNameTouched = ref(false);
const cardDraftLimit = ref('');
const cardDraftColor = ref<string>(essenceColors[6]);
const cardDraftSheen = ref<string>(sheenColors[1]);
const cardError = ref<string | null>(null);

const selectedPreset = computed(
  () => CARD_REWARD_PRESETS.find((p) => p.id === cardDraftPresetId.value) ?? null,
);

const cardPreviewStyle = computed(() => ({
  background: essenceGradient(cardDraftColor.value),
  color: essenceInk(cardDraftColor.value),
  ...sheenVars(cardDraftSheen.value),
}));

function selectPreset(presetId: string | null): void {
  cardDraftPresetId.value = presetId;
  cardError.value = null;
  const preset = CARD_REWARD_PRESETS.find((p) => p.id === presetId) ?? null;
  if (!cardNameTouched.value || cardDraftName.value.trim() === '') {
    cardDraftName.value = preset?.label ?? '';
  }
}

function onLimitInput(e: Event): void {
  cardError.value = null;
  cardDraftLimit.value = applyMoneyInputEvent(e, cardDraftLimit.value, { allowNegative: false });
}

function saveCard(): void {
  const trimmed = cardDraftName.value.trim().replace(/\s+/g, ' ');
  if (normalizeAccountName(trimmed) === '') {
    cardError.value = 'Enter a card name.';
    return;
  }
  if (props.isDuplicateName(trimmed)) {
    cardError.value = 'An account with this name already exists.';
    return;
  }

  let limitCentavos: number | null = null;
  if (cardDraftLimit.value.trim() !== '') {
    const parsed = parsePesoInputToCentavos(cardDraftLimit.value);
    if (parsed === null || parsed <= 0) {
      cardError.value = 'Enter a valid credit limit.';
      return;
    }
    limitCentavos = parsed;
  }

  const preset = selectedPreset.value;
  emit('add', {
    id: `acc-${crypto.randomUUID()}`,
    name: trimmed,
    essence_color: cardDraftColor.value,
    sheen_color: cardDraftSheen.value,
    credit_limit: limitCentavos,
    points_rate: preset?.config.earn_rate_centavos ?? null,
    preset_id: preset?.id ?? null,
    reward_config: preset ? serializeRewardConfig(preset.config) : null,
    summary: preset ? preset.summary : 'Credit card',
  });
}
</script>

<template>
  <BaseSheet aria-label="Add credit card" @close="$emit('close')">
    <div class="card-sheet">
      <div class="sheet-head">
        <h2 class="sheet-title">Add credit card</h2>
        <button type="button" class="sheet-close" aria-label="Close" @click="$emit('close')">
          <CategoryIcon name="x" :size="18" />
        </button>
      </div>

      <div class="card-preview ui-sheen" :style="cardPreviewStyle">
        <div class="card-preview-top">
          <span class="card-preview-name">{{ cardDraftName.trim() || 'Credit Card' }}</span>
          <span v-if="selectedPreset" class="card-preview-pill">Rewards on</span>
        </div>
        <div class="card-preview-sub">
          {{ selectedPreset ? selectedPreset.summary : 'Standard credit card' }}
        </div>
      </div>

      <div class="sheet-field">
        <label class="sheet-label" for="onb-card-name">Card name</label>
        <input
          id="onb-card-name"
          v-model="cardDraftName"
          type="text"
          class="text-input"
          placeholder="e.g. Maya Black, BPI Amore"
          aria-label="Credit card name"
          @input="cardNameTouched = true; cardError = null"
        />
      </div>

      <div class="sheet-field">
        <label class="sheet-label" for="onb-card-limit">Credit limit (optional)</label>
        <div class="limit-input-wrap">
          <span class="peso-prefix mono">₱</span>
          <input
            id="onb-card-limit"
            type="text"
            inputmode="decimal"
            class="text-input mono"
            :value="cardDraftLimit"
            placeholder="50,000"
            aria-label="Credit limit"
            @input="onLimitInput"
          />
        </div>
      </div>

      <div class="sheet-field">
        <span class="sheet-label">PH reward preset</span>
        <div class="preset-grid" role="group" aria-label="PH reward preset">
          <button
            v-for="preset in CARD_QUICK_PRESETS"
            :key="preset.id"
            type="button"
            class="card-preset-btn"
            :class="{ active: cardDraftPresetId === preset.id }"
            :aria-pressed="cardDraftPresetId === preset.id"
            @click="selectPreset(preset.id)"
          >
            <span class="card-preset-name">{{ preset.label }}</span>
            <span class="card-preset-sub">{{ preset.summary }}</span>
          </button>
          <button
            type="button"
            class="card-preset-btn"
            :class="{ active: cardDraftPresetId === null }"
            :aria-pressed="cardDraftPresetId === null"
            @click="selectPreset(null)"
          >
            <span class="card-preset-name">No preset</span>
            <span class="card-preset-sub">Configure later</span>
          </button>
        </div>
      </div>

      <div class="sheet-field">
        <span class="sheet-label">Card color</span>
        <div class="swatch-row" role="group" aria-label="Card color">
          <button
            v-for="color in essenceColors"
            :key="color"
            type="button"
            class="swatch"
            :class="{ active: cardDraftColor === color }"
            :style="{ background: color }"
            :aria-label="`Card color ${color}`"
            :aria-pressed="cardDraftColor === color"
            @click="cardDraftColor = color"
          />
        </div>
      </div>

      <div class="sheet-field">
        <span class="sheet-label">Metallic sheen</span>
        <div class="sheen-row" role="group" aria-label="Metallic sheen">
          <button
            v-for="sheen in sheenColors"
            :key="sheen"
            type="button"
            class="swatch sheen-swatch"
            :class="{ active: cardDraftSheen === sheen }"
            :style="{ background: sheen }"
            :aria-label="`Sheen ${sheen}`"
            :aria-pressed="cardDraftSheen === sheen"
            @click="cardDraftSheen = sheen"
          />
        </div>
      </div>

      <p v-if="cardError !== null" class="inline-error" role="alert">
        {{ cardError }}
      </p>

      <button type="button" class="btn-primary" @click="saveCard">
        Add card
      </button>
    </div>
  </BaseSheet>
</template>

<style scoped>
.card-sheet {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sheet-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}

.sheet-close {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  color: var(--color-textDim);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.card-preview {
  padding: 14px 16px;
  border-radius: var(--radius-card);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.card-preview-top,
.card-preview-sub {
  position: relative;
  z-index: 1;
}

.card-preview-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.card-preview-name {
  font-size: var(--text-base);
  font-weight: 800;
}

.card-preview-pill {
  padding: 3px 8px;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.18);
  font-size: 11px;
  font-weight: 700;
}

.card-preview-sub {
  font-size: 12px;
  opacity: 0.85;
}

.sheet-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sheet-label {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-textDim);
}

.limit-input-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
}

.peso-prefix {
  font-size: var(--text-sm);
  font-weight: 700;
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

.preset-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.card-preset-btn {
  min-height: 44px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: var(--surface-canvas);
  color: var(--color-text);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  text-align: left;
}

.card-preset-btn.active {
  border-color: var(--color-primary);
  background: var(--surface-subtle);
}

.card-preset-name {
  font-size: 12px;
  font-weight: 700;
  line-height: 1.2;
}

.card-preset-sub {
  font-size: 11px;
  color: var(--color-textDim);
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.swatch-row {
  display: grid;
  grid-template-columns: repeat(6, 28px);
  gap: 8px;
}

.sheen-row {
  display: flex;
  align-items: center;
  gap: 10px;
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

.sheen-swatch {
  border: 1px solid var(--color-border);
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

.btn-primary {
  width: 100%;
  min-height: 46px;
  border-radius: 12px;
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-size: var(--text-base);
  font-weight: 700;
  transition: transform var(--dur-press) var(--ease-standard);
}

.btn-primary:active {
  transform: scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .btn-primary {
    transition-duration: 120ms !important;
  }

  .btn-primary:active {
    transform: none !important;
  }
}
</style>
