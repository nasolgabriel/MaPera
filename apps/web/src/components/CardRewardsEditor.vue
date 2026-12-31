<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { CARD_REWARD_PRESETS, findRewardPreset } from '../data/cardRewardPresets';
import {
  serializeRewardConfig,
  type RewardCategoryRule,
  type RewardConfig,
  type RewardKind,
} from '../domain/rewards';
import {
  applyMoneyInputEvent,
  formatCentavosForInput,
  parseMoneyToCentavos,
} from '../utils/moneyInput';
import type { Category } from '../db/repositories/types';

const REWARD_KINDS: ReadonlyArray<{ id: RewardKind; label: string }> = [
  { id: 'points', label: 'Points' },
  { id: 'miles', label: 'Miles' },
  { id: 'cashback', label: 'Cashback' },
];

interface EditableRule {
  uid: number;
  category_id: string | null;
  category_name: string;
  rateText: string;
}

const props = defineProps<{
  initialConfig: RewardConfig | null;
  categories: Category[];
}>();

const emit = defineEmits<{
  change: [];
  'update:error': [error: string | null];
}>();

let nextRuleUid = 1;

function defaultUnitForKind(kind: RewardKind): string {
  if (kind === 'points') return 'pts';
  if (kind === 'miles') return 'miles';
  return 'PHP';
}

function formatBpsAsPercent(bps: number): string {
  const formatted = formatCentavosForInput(bps);
  return formatted.includes('.') ? formatted.replace(/\.?0+$/, '') : formatted;
}

function parseWholePositiveInt(text: string): number | null {
  const cleaned = text.trim().replace(/[,\s]/g, '');
  if (!/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function parseNonNegativeMultiplier(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const expenseCategories = computed(() => props.categories.filter((c) => c.kind === 'expense'));
const categoriesById = computed(() => new Map(props.categories.map((c) => [c.id, c])));

const rewardSelection = ref<string>('none');
const rewardKind = ref<RewardKind>('points');
const unitLabel = ref('pts');
const baseRateText = ref('');
const cashbackRateText = ref('');
const monthlyCapText = ref('');
const categoryRules = ref<EditableRule[]>([]);
const rulesExpanded = ref(false);

function resolveRuleCategoryName(rule: RewardCategoryRule): string {
  if (rule.category_id) {
    const cat = categoriesById.value.get(rule.category_id);
    if (cat) return cat.name;
  }
  return rule.category_name.trim();
}

function applyConfig(cfg: RewardConfig | null): void {
  if (cfg === null) {
    rewardSelection.value = 'none';
    rewardKind.value = 'points';
    unitLabel.value = 'pts';
    baseRateText.value = '';
    cashbackRateText.value = '';
    monthlyCapText.value = '';
    categoryRules.value = [];
    rulesExpanded.value = false;
    return;
  }

  const matchedPreset = findRewardPreset(cfg.preset_id);
  rewardSelection.value = matchedPreset ? matchedPreset.id : 'custom';
  rewardKind.value = cfg.kind;
  unitLabel.value = cfg.unit_label;

  if (cfg.kind === 'points' || cfg.kind === 'miles') {
    baseRateText.value =
      cfg.earn_rate_centavos !== null ? formatCentavosForInput(cfg.earn_rate_centavos) : '';
    cashbackRateText.value = '';
    monthlyCapText.value = cfg.monthly_cap !== null ? String(cfg.monthly_cap) : '';
    categoryRules.value = cfg.category_rules.map((r) => ({
      uid: nextRuleUid++,
      category_id: r.category_id ?? null,
      category_name: resolveRuleCategoryName(r),
      rateText: r.multiplier !== undefined ? String(r.multiplier) : '1',
    }));
  } else {
    baseRateText.value = '';
    cashbackRateText.value =
      cfg.cashback_bps !== null ? formatBpsAsPercent(cfg.cashback_bps) : '';
    monthlyCapText.value = cfg.monthly_cap !== null ? formatCentavosForInput(cfg.monthly_cap) : '';
    categoryRules.value = cfg.category_rules.map((r) => ({
      uid: nextRuleUid++,
      category_id: r.category_id ?? null,
      category_name: resolveRuleCategoryName(r),
      rateText: r.cashback_bps !== undefined ? formatBpsAsPercent(r.cashback_bps) : '0',
    }));
  }
  rulesExpanded.value = false;
}

applyConfig(props.initialConfig);

watch(
  () => props.initialConfig,
  (cfg) => {
    applyConfig(cfg);
  },
);

const ruleCategoryOptions = computed(() => {
  const seen = new Set<string>();
  const names: string[] = [];
  const push = (rawName: string) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    names.push(trimmed);
  };
  for (const cat of expenseCategories.value) push(cat.name);
  for (const rule of categoryRules.value) push(rule.category_name);
  return names;
});

const hasSecondaryFields = computed(
  () => monthlyCapText.value.trim() !== '' || categoryRules.value.length > 0,
);

const pointsOrMilesError = computed(() => {
  if (rewardKind.value === 'cashback') return null;
  const trimmed = baseRateText.value.trim();
  if (trimmed === '' && !hasSecondaryFields.value) return null;
  const val = parseMoneyToCentavos(trimmed, { allowNegative: false });
  if (val !== null && val > 0) return null;
  return rewardKind.value === 'points'
    ? 'Points rate must be greater than ₱0.'
    : 'Miles rate must be greater than ₱0.';
});

const cashbackRateError = computed(() => {
  if (rewardKind.value !== 'cashback') return null;
  const trimmed = cashbackRateText.value.trim();
  if (trimmed === '') return null;
  const val = parseMoneyToCentavos(trimmed, { allowNegative: false });
  return val !== null && val >= 0 && val <= 10000
    ? null
    : 'Cashback rate must be between 0% and 100%.';
});

const monthlyCapError = computed(() => {
  if (monthlyCapText.value.trim() === '') return null;
  if (rewardKind.value === 'cashback') {
    const val = parseMoneyToCentavos(monthlyCapText.value, { allowNegative: false });
    return val !== null && val > 0 ? null : 'Monthly cap must be greater than ₱0.';
  }
  return parseWholePositiveInt(monthlyCapText.value) !== null
    ? null
    : 'Monthly cap must be a whole number greater than 0.';
});

const categoryRulesError = computed(() => {
  for (const rule of categoryRules.value) {
    const hasCategory =
      (rule.category_id !== null && rule.category_id.trim() !== '') ||
      rule.category_name.trim() !== '';
    if (!hasCategory) return 'Select a category for each reward rule.';

    if (rewardKind.value === 'cashback') {
      const bps = parseMoneyToCentavos(rule.rateText, { allowNegative: false });
      if (bps === null || bps < 0 || bps > 10000) {
        return 'Category cashback must be between 0% and 100%.';
      }
    } else if (parseNonNegativeMultiplier(rule.rateText) === null) {
      return 'Category multiplier must be 0 or greater.';
    }
  }
  return null;
});

const validationError = computed(
  () =>
    pointsOrMilesError.value ??
    cashbackRateError.value ??
    monthlyCapError.value ??
    categoryRulesError.value,
);

watch(
  validationError,
  (err) => {
    emit('update:error', err);
  },
  { immediate: true },
);

watch(
  [
    rewardSelection,
    rewardKind,
    unitLabel,
    baseRateText,
    cashbackRateText,
    monthlyCapText,
    categoryRules,
  ],
  () => {
    emit('change');
  },
  { deep: true },
);

function markCustomIfNeeded(): void {
  if (rewardSelection.value !== 'custom') {
    rewardSelection.value = 'custom';
  }
}

function onBaseRateInput(e: Event): void {
  baseRateText.value = applyMoneyInputEvent(e, baseRateText.value, { allowNegative: false });
  markCustomIfNeeded();
}

function onCashbackRateInput(e: Event): void {
  cashbackRateText.value = applyMoneyInputEvent(e, cashbackRateText.value, {
    allowNegative: false,
  });
  markCustomIfNeeded();
}

function onMonthlyCapInput(e: Event): void {
  const el = e.target as HTMLInputElement | null;
  if (!el) return;
  monthlyCapText.value =
    rewardKind.value === 'cashback'
      ? applyMoneyInputEvent(e, monthlyCapText.value, { allowNegative: false })
      : el.value;
  markCustomIfNeeded();
}

function selectRewardChip(choice: string): void {
  if (choice === 'none') {
    applyConfig(null);
    return;
  }
  if (choice === 'custom') {
    rewardSelection.value = 'custom';
    return;
  }
  const preset = findRewardPreset(choice);
  if (preset) applyConfig(preset.config);
}

function selectRewardKind(nextKind: RewardKind): void {
  const prevKind = rewardKind.value;
  if (prevKind === nextKind) return;

  const trimmedUnit = unitLabel.value.trim();
  if (
    trimmedUnit === '' ||
    trimmedUnit === 'pts' ||
    trimmedUnit === 'miles' ||
    trimmedUnit === 'PHP'
  ) {
    unitLabel.value = defaultUnitForKind(nextKind);
  }

  const crossingMode =
    (prevKind === 'cashback' && nextKind !== 'cashback') ||
    (prevKind !== 'cashback' && nextKind === 'cashback');
  if (crossingMode) {
    categoryRules.value = categoryRules.value.map((r) => ({ ...r, rateText: '0' }));
  }

  rewardKind.value = nextKind;
  markCustomIfNeeded();
}

function addCategoryRule(): void {
  categoryRules.value = [
    ...categoryRules.value,
    {
      uid: nextRuleUid++,
      category_id: null,
      category_name: '',
      rateText: rewardKind.value === 'cashback' ? '0' : '2',
    },
  ];
  rulesExpanded.value = true;
  markCustomIfNeeded();
}

function updateRuleCategory(uid: number, selectedName: string): void {
  const match = expenseCategories.value.find(
    (c) => c.name.trim().toLowerCase() === selectedName.trim().toLowerCase(),
  );
  categoryRules.value = categoryRules.value.map((r) =>
    r.uid === uid
      ? {
          ...r,
          category_id: match?.id ?? null,
          category_name: match?.name ?? selectedName.trim(),
        }
      : r,
  );
  markCustomIfNeeded();
}

function updateRuleRate(uid: number, nextRate: string): void {
  categoryRules.value = categoryRules.value.map((r) =>
    r.uid === uid ? { ...r, rateText: nextRate } : r,
  );
  markCustomIfNeeded();
}

function removeCategoryRule(uid: number): void {
  categoryRules.value = categoryRules.value.filter((r) => r.uid !== uid);
  markCustomIfNeeded();
}

function buildPayload(): { points_rate: number | null; reward_config: string | null } {
  const presetId =
    rewardSelection.value !== 'none' && rewardSelection.value !== 'custom'
      ? rewardSelection.value
      : null;

  const builtRules: RewardCategoryRule[] = categoryRules.value.map((rule) => {
    const match = expenseCategories.value.find(
      (c) =>
        (rule.category_id !== null && c.id === rule.category_id) ||
        c.name.trim().toLowerCase() === rule.category_name.trim().toLowerCase(),
    );
    const catId = match?.id ?? rule.category_id ?? null;
    const catName = match?.name ?? rule.category_name.trim();

    if (rewardKind.value === 'cashback') {
      const bps = parseMoneyToCentavos(rule.rateText, { allowNegative: false }) ?? 0;
      return {
        ...(catId !== null ? { category_id: catId } : {}),
        category_name: catName,
        cashback_bps: bps,
      };
    }

    const mult = parseNonNegativeMultiplier(rule.rateText) ?? 1;
    return {
      ...(catId !== null ? { category_id: catId } : {}),
      category_name: catName,
      multiplier: mult,
    };
  });

  if (rewardKind.value === 'cashback') {
    const hasRate = cashbackRateText.value.trim() !== '';
    const hasCap = monthlyCapText.value.trim() !== '';
    if (!hasRate && !hasCap && builtRules.length === 0) {
      return { points_rate: null, reward_config: null };
    }
    const cashbackBps = hasRate
      ? parseMoneyToCentavos(cashbackRateText.value, { allowNegative: false })
      : 0;
    if (cashbackBps === null) return { points_rate: null, reward_config: null };
    const monthlyCap = hasCap
      ? parseMoneyToCentavos(monthlyCapText.value, { allowNegative: false })
      : null;

    const config: RewardConfig = {
      preset_id: presetId,
      kind: 'cashback',
      unit_label: unitLabel.value.trim() || 'PHP',
      earn_rate_centavos: null,
      cashback_bps: cashbackBps,
      monthly_cap: monthlyCap,
      category_rules: builtRules,
    };
    return {
      points_rate: null,
      reward_config: serializeRewardConfig(config),
    };
  }

  if (baseRateText.value.trim() === '') {
    return { points_rate: null, reward_config: null };
  }
  const earnRate = parseMoneyToCentavos(baseRateText.value, { allowNegative: false });
  if (earnRate === null || earnRate <= 0) {
    return { points_rate: null, reward_config: null };
  }
  const monthlyCap =
    monthlyCapText.value.trim() !== '' ? parseWholePositiveInt(monthlyCapText.value) : null;

  const config: RewardConfig = {
    preset_id: presetId,
    kind: rewardKind.value,
    unit_label: unitLabel.value.trim() || defaultUnitForKind(rewardKind.value),
    earn_rate_centavos: earnRate,
    cashback_bps: null,
    monthly_cap: monthlyCap,
    category_rules: builtRules,
  };
  return {
    points_rate: earnRate,
    reward_config: serializeRewardConfig(config),
  };
}

defineExpose({ buildPayload });
</script>

<template>
  <div class="rewards-section">
    <span class="field-label">Rewards</span>
    <div class="preset-row scroll-x-hidden" role="group" aria-label="Reward presets">
      <button
        type="button"
        class="preset-chip"
        :class="{ active: rewardSelection === 'none' }"
        :aria-pressed="rewardSelection === 'none'"
        @click="selectRewardChip('none')"
      >
        None
      </button>
      <button
        v-for="preset in CARD_REWARD_PRESETS"
        :key="preset.id"
        type="button"
        class="preset-chip"
        :class="{ active: rewardSelection === preset.id }"
        :aria-pressed="rewardSelection === preset.id"
        @click="selectRewardChip(preset.id)"
      >
        {{ preset.label }}
      </button>
      <button
        type="button"
        class="preset-chip"
        :class="{ active: rewardSelection === 'custom' }"
        :aria-pressed="rewardSelection === 'custom'"
        @click="selectRewardChip('custom')"
      >
        Custom
      </button>
    </div>

    <div class="reward-kind-row" role="group" aria-label="Reward type">
      <button
        v-for="rk in REWARD_KINDS"
        :key="rk.id"
        type="button"
        class="kind-pill"
        :class="{ active: rewardKind === rk.id }"
        :aria-pressed="rewardKind === rk.id"
        @click="selectRewardKind(rk.id)"
      >
        {{ rk.label }}
      </button>
    </div>

    <label class="row-field">
      <span class="row-label">unit label</span>
      <span class="row-input">
        <input
          v-model="unitLabel"
          type="text"
          class="unit-input"
          :placeholder="defaultUnitForKind(rewardKind)"
          aria-label="Reward unit label"
          @input="markCustomIfNeeded"
        />
      </span>
    </label>

    <label
      v-if="rewardKind !== 'cashback'"
      :class="['row-field', { invalid: pointsOrMilesError !== null }]"
    >
      <span class="row-label">{{ rewardKind === 'miles' ? 'miles rate' : 'points rate' }}</span>
      <span class="row-input mono">
        1 {{ rewardKind === 'miles' ? 'mile' : 'pt' }} / ₱
        <input
          type="text"
          :value="baseRateText"
          inputmode="decimal"
          :placeholder="rewardKind === 'miles' ? '40' : '25'"
          :aria-label="rewardKind === 'miles' ? 'Pesos per mile' : 'Pesos per point'"
          :aria-invalid="pointsOrMilesError !== null"
          @input="onBaseRateInput"
        />
      </span>
    </label>

    <label
      v-else
      :class="['row-field', { invalid: cashbackRateError !== null }]"
    >
      <span class="row-label">base cashback</span>
      <span class="row-input mono">
        <input
          type="text"
          :value="cashbackRateText"
          inputmode="decimal"
          placeholder="1"
          aria-label="Cashback percentage"
          :aria-invalid="cashbackRateError !== null"
          @input="onCashbackRateInput"
        />%
      </span>
    </label>

    <label :class="['row-field', { invalid: monthlyCapError !== null }]">
      <span class="row-label">monthly cap</span>
      <span class="row-input mono">
        <template v-if="rewardKind === 'cashback'">₱ </template>
        <input
          type="text"
          :value="monthlyCapText"
          :inputmode="rewardKind === 'cashback' ? 'decimal' : 'numeric'"
          placeholder="None"
          aria-label="Monthly reward cap"
          :aria-invalid="monthlyCapError !== null"
          @input="onMonthlyCapInput"
        />
        <template v-if="rewardKind !== 'cashback'">{{ unitLabel.trim() || defaultUnitForKind(rewardKind) }}</template>
      </span>
    </label>

    <div class="rules-block">
      <button
        type="button"
        class="rules-toggle"
        :aria-expanded="rulesExpanded"
        @click="rulesExpanded = !rulesExpanded"
      >
        <span>Category rules ({{ categoryRules.length }})</span>
        <span class="rules-chevron">{{ rulesExpanded ? 'Hide' : 'Edit' }}</span>
      </button>

      <div v-if="rulesExpanded" class="rules-body">
        <p v-if="categoryRules.length === 0" class="hint">
          No category overrides. Base rate applies to all categories.
        </p>

        <div v-for="(rule, idx) in categoryRules" :key="rule.uid" class="rule-row">
          <select
            class="rule-select"
            :value="rule.category_name"
            :aria-label="`Rule ${idx + 1} category`"
            @change="updateRuleCategory(rule.uid, ($event.target as HTMLSelectElement).value)"
          >
            <option value="">Select category</option>
            <option v-for="catName in ruleCategoryOptions" :key="catName" :value="catName">
              {{ catName }}
            </option>
          </select>

          <label class="rule-rate mono">
            <input
              type="text"
              inputmode="decimal"
              :value="rule.rateText"
              :placeholder="rewardKind === 'cashback' ? '0' : '2'"
              :aria-label="
                rewardKind === 'cashback'
                  ? `Rule ${idx + 1} cashback percentage`
                  : `Rule ${idx + 1} multiplier`
              "
              @input="updateRuleRate(rule.uid, ($event.target as HTMLInputElement).value)"
            />
            <span>{{ rewardKind === 'cashback' ? '%' : '×' }}</span>
          </label>

          <button
            type="button"
            class="rule-remove"
            :aria-label="`Remove rule ${idx + 1}`"
            @click="removeCategoryRule(rule.uid)"
          >
            ×
          </button>
        </div>

        <button type="button" class="add-rule-btn" @click="addCategoryRule">
          + Add category rule
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.field-label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}
.hint {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}
.rewards-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 4px;
  border-top: 1px solid var(--divider-subtle);
  padding-top: 12px;
}
.preset-row {
  display: flex;
  gap: 6px;
  padding-bottom: 2px;
}
.preset-chip {
  flex: none;
  min-height: 44px;
  padding: 0 12px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-xs);
  font-weight: 700;
  white-space: nowrap;
}
.preset-chip.active {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-onPrimary);
}
.reward-kind-row {
  display: flex;
  gap: 6px;
}
.kind-pill {
  flex: 1;
  min-height: 44px;
  padding: 0 10px;
  border-radius: 12px;
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 600;
}
.kind-pill.active {
  background: var(--color-primary);
  color: var(--color-onPrimary);
  font-weight: 700;
}
.row-field {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: var(--surface-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--text-sm);
}
.row-field.invalid {
  border-color: var(--color-danger);
}
.row-label {
  color: var(--color-textDim);
}
.row-input {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: var(--text-sm);
  font-weight: 600;
}
.row-input input {
  width: 68px;
  min-width: 0;
  border: none;
  border-bottom: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text);
  font: inherit;
  text-align: right;
}
.row-input input.unit-input {
  width: 112px;
}
.row-input input:focus {
  outline: none;
  border-bottom-color: var(--color-primary);
}
.row-input input::placeholder {
  color: var(--color-textDim);
  font-weight: 400;
  opacity: 0.6;
}
.rules-block {
  border-radius: 12px;
  background: var(--surface-subtle);
  overflow: hidden;
}
.rules-toggle {
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text);
}
.rules-chevron {
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-primary);
}
.rules-body {
  padding: 0 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rule-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.rule-select {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--surface-card);
  color: var(--color-text);
  font: inherit;
  font-size: var(--text-sm);
}
.rule-rate {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-height: 44px;
  padding: 0 8px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--surface-card);
  font-size: var(--text-sm);
  font-weight: 600;
}
.rule-rate input {
  width: 44px;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  text-align: right;
}
.rule-rate input:focus {
  outline: none;
}
.rule-remove {
  min-width: 44px;
  min-height: 44px;
  border-radius: 10px;
  background: var(--surface-card);
  color: var(--color-textDim);
  font-size: 18px;
  font-weight: 700;
}
.add-rule-btn {
  min-height: 44px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px dashed var(--color-border);
  color: var(--color-primary);
  font-size: var(--text-sm);
  font-weight: 700;
  align-self: flex-start;
}
</style>
