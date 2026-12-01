<script setup lang="ts">
import CategoryIcon from './CategoryIcon.vue';

defineProps<{ total: number; paidCount: number; dueCount: number }>();
defineEmits<{ open: [] }>();

function pesoWhole(centavos: number): string {
  const opts =
    centavos % 100 === 0
      ? { maximumFractionDigits: 0 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return `₱ ${(centavos / 100).toLocaleString('en-PH', opts)}`;
}
</script>

<template>
  <button type="button" class="dues-card ui-card" aria-label="Open monthly dues" @click="$emit('open')">
    <span class="ui-icon-circle" aria-hidden="true">
      <CategoryIcon name="clock" :size="20" :stroke-width="1.9" />
    </span>

    <span class="dues-body">
      <span class="dues-title">Dues this month</span>
      <span class="dues-progress">
        <span class="ticks" aria-hidden="true">
          <i v-for="i in dueCount" :key="i" :class="['tick', { paid: i <= paidCount }]"></i>
        </span>
        <span class="dues-count">{{ paidCount }} of {{ dueCount }} paid</span>
      </span>
    </span>

    <span class="dues-right">
      <span class="dues-total mono">{{ pesoWhole(total) }}</span>
      <CategoryIcon name="arrow-right" :size="17" :stroke-width="1.9" class="chevron" />
    </span>
  </button>
</template>

<style scoped>
.dues-card {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  text-align: left;
  padding: 14px 16px;
  transition: transform var(--dur-press) var(--ease-standard);
}

.dues-card:active {
  transform: scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .dues-card {
    transition: none;
  }
  .dues-card:active {
    transform: none;
  }
}

.dues-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.dues-title {
  font-size: var(--text-md);
  font-weight: 700;
  color: var(--color-text);
}

.dues-progress {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ticks {
  display: flex;
  gap: 4px;
}

.tick {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-border);
}

.tick.paid {
  background: var(--color-success);
}

.dues-count {
  font-size: var(--text-sm);
  color: var(--color-textDim);
}

.dues-right {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
}

.dues-total {
  font-size: var(--text-md);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-text);
}

.chevron {
  color: var(--color-textDim);
}
</style>
