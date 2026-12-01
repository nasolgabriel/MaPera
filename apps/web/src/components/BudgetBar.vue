<script setup lang="ts">
import { computed } from 'vue';
import CategoryIcon from './CategoryIcon.vue';

const props = defineProps<{
  label: string;
  icon?: string | null;
  spent: number;
  cap: number;
  used: number | null;
}>();

const WARN_AT = 80;

const state = computed(() => {
  if (props.used === null) return 'normal';
  if (props.used > 100) return 'over';
  if (props.used >= WARN_AT) return 'warn';
  return 'normal';
});

const fillWidth = computed(() => `${Math.min(props.used ?? 0, 100)}%`);

function pesoPlain(centavos: number): string {
  const opts =
    centavos % 100 === 0
      ? { maximumFractionDigits: 0 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return `₱${(centavos / 100).toLocaleString('en-PH', opts)}`;
}
</script>

<template>
  <div class="budget-bar">
    <div class="head">
      <span class="lead">
        <CategoryIcon v-if="icon" :name="icon" :size="17" class="bar-icon" />
        <span class="label">{{ label }}</span>
      </span>
      <span class="numbers mono">{{ pesoPlain(spent) }} <span class="sep">/</span> {{ pesoPlain(cap) }}</span>
    </div>
    <div class="track">
      <div :class="['fill', state]" :style="{ width: fillWidth }"></div>
    </div>
    <div v-if="used !== null && state !== 'normal'" :class="['note', state]">
      <span class="mono">{{ Math.round(used) }}%</span> — {{ state === 'over' ? 'Over budget cap' : `Approaching ${WARN_AT}% cap` }}
    </div>
  </div>
</template>

<style scoped>
.budget-bar {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.lead {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.bar-icon {
  color: var(--color-primary);
}

.label {
  font-size: var(--text-md);
  font-weight: 700;
  color: var(--color-text);
}

.numbers {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text);
}

.sep {
  color: var(--color-textDim);
}

.track {
  height: 9px;
  border-radius: 999px;
  background: var(--surface-subtle);
  overflow: hidden;
}

.fill {
  height: 100%;
  border-radius: 999px;
  background: var(--color-primary);
  transition: width 300ms var(--ease-standard);
}

.fill.warn {
  background: var(--color-accent);
}

.fill.over {
  background: var(--color-danger);
}

.note {
  font-size: var(--text-xs);
  font-weight: 600;
}

.note.warn {
  color: var(--color-accentText);
}

.note.over {
  color: var(--color-danger);
}
</style>
