<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  label: string;
  value: string;
  sub?: string;
  delta?: number | null;
  goodDirection?: 'up' | 'down';
}>();

const good = computed(() => props.goodDirection ?? 'up');

const deltaLabel = computed(() => {
  if (props.delta === null || props.delta === undefined) return null;
  const rounded = Math.round(props.delta);
  if (rounded === 0) return { text: 'No change vs last mo', tone: 'flat' as const };
  const up = rounded > 0;
  const isGood = (up && good.value === 'up') || (!up && good.value === 'down');
  return {
    text: `${up ? '▲' : '▼'} ${Math.abs(rounded)}% vs last mo`,
    tone: isGood ? ('good' as const) : ('bad' as const),
  };
});
</script>

<template>
  <div class="stat-card ui-card">
    <span class="label">{{ label }}</span>
    <span class="value amount">{{ value }}</span>
    <span v-if="sub" class="sub">{{ sub }}</span>
    <span v-if="deltaLabel" class="delta mono" :class="deltaLabel.tone">{{ deltaLabel.text }}</span>
  </div>
</template>

<style scoped>
.stat-card {
  padding: 15px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-textDim);
}

.value {
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--color-text);
}

.sub {
  font-size: var(--text-xs);
  color: var(--color-textDim);
}

.delta {
  margin-top: 2px;
  font-size: var(--text-xs);
  font-weight: 700;
  color: var(--color-textDim);
}

.delta.good {
  color: var(--color-success);
}

.delta.bad {
  color: var(--color-danger);
}
</style>
