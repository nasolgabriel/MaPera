<script setup lang="ts">
import { computed } from 'vue';
import { useSheetGuard } from '../composables/useSheetGuard';

export interface SelectOption {
  value: string;
  label: string;
  subtitle?: string;
  group?: string;
  color?: string;
  disabled?: boolean;
}

const props = withDefaults(
  defineProps<{
    modelValue: string;
    options: SelectOption[];
    title: string;
    emptyMessage?: string;
  }>(),
  { emptyMessage: 'No options available.' },
);

const emit = defineEmits<{
  'update:modelValue': [value: string];
  close: [];
}>();

useSheetGuard(() => emit('close'));

interface OptionGroup {
  key: string;
  label: string | null;
  items: SelectOption[];
}

const groups = computed<OptionGroup[]>(() => {
  const map = new Map<string, OptionGroup>();
  for (const opt of props.options) {
    const key = opt.group ?? '';
    let group = map.get(key);
    if (!group) {
      group = { key, label: opt.group ?? null, items: [] };
      map.set(key, group);
    }
    group.items.push(opt);
  }
  return Array.from(map.values());
});

function pick(opt: SelectOption): void {
  if (opt.disabled) return;
  emit('update:modelValue', opt.value);
  emit('close');
}
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel" role="dialog" aria-modal="true" :aria-label="title">
      <h2 class="title">{{ title }}</h2>

      <p v-if="options.length === 0" class="empty">{{ emptyMessage }}</p>

      <div v-else class="groups">
        <div v-for="group in groups" :key="group.key" class="group">
          <h3 v-if="group.label" class="group-label">{{ group.label }}</h3>
          <div class="list">
            <button
              v-for="opt in group.items"
              :key="opt.value"
              type="button"
              :class="['option', { selected: opt.value === modelValue }]"
              :disabled="opt.disabled"
              :aria-pressed="opt.value === modelValue"
              @click="pick(opt)"
            >
              <span
                v-if="opt.color"
                class="dot"
                :style="{ background: opt.color }"
                aria-hidden="true"
              ></span>
              <span class="option-text">
                <span class="option-label">{{ opt.label }}</span>
                <span v-if="opt.subtitle" class="option-sub">{{ opt.subtitle }}</span>
              </span>
              <svg
                v-if="opt.value === modelValue"
                class="check"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M20 6L9 17l-5-5" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <button type="button" class="cancel" @click="emit('close')">Cancel</button>
    </section>
  </div>
</template>

<style scoped>
.title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
  color: var(--color-text);
}

.empty {
  margin: 0;
  padding: 16px 4px;
  font-size: var(--text-base);
  color: var(--color-textDim);
  text-align: center;
}

.groups {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.group-label {
  margin: 0;
  padding: 0 4px;
  font-size: var(--text-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-textDim);
}

.list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.option {
  width: 100%;
  min-height: 48px;
  padding: 10px 14px;
  border-radius: var(--radius-tile);
  border: 1px solid var(--color-border);
  background: var(--surface-subtle);
  color: var(--color-text);
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard),
    border-color var(--dur-press) var(--ease-standard);
}

.option:active:not(:disabled) {
  transform: scale(0.985);
}

.option.selected {
  border-color: var(--color-primary);
  background: var(--surface-icon);
}

.option:disabled {
  opacity: 0.45;
  cursor: default;
}

.dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.option-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.option-label {
  font-size: var(--text-md);
  font-weight: 700;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.option.selected .option-label {
  color: var(--color-primary);
}

.option-sub {
  font-size: var(--text-xs);
  color: var(--color-textDim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.check {
  flex: none;
  color: var(--color-primary);
}

.cancel {
  min-height: 48px;
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  color: var(--color-text);
  font-size: var(--text-base);
  font-weight: 700;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard);
}

.cancel:active {
  transform: scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .option:active:not(:disabled),
  .cancel:active {
    transform: none;
  }

  .option,
  .cancel {
    transition-property: opacity, background-color, color, border-color;
    transition-duration: 120ms;
  }
}
</style>
