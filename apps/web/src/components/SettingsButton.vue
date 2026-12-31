<script setup lang="ts">
import { useRouter } from 'vue-router';
import CategoryIcon from './CategoryIcon.vue';

const props = withDefaults(
  defineProps<{
    to?: string;
    label?: string;
    compact?: boolean;
  }>(),
  { to: '/more', label: 'Settings', compact: false },
);

const router = useRouter();

function openSettings(): void {
  void router.push(props.to);
}
</script>

<template>
  <button
    type="button"
    :class="['settings-btn', { compact }]"
    :aria-label="label"
    @click="openSettings"
  >
    <CategoryIcon name="settings" :size="compact ? 18 : 20" :stroke-width="1.85" />
  </button>
</template>

<style scoped>
.settings-btn {
  flex: none;
  width: 44px;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  border-radius: 50%;
  background: var(--surface-card);
  border: 1px solid var(--divider-subtle);
  color: var(--color-primary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--shadow-card);
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard);
}

.settings-btn.compact {
  width: 40px;
  height: 40px;
  min-width: 40px;
  min-height: 40px;
}

.settings-btn:active {
  transform: scale(0.92);
  background: var(--color-muted);
}

@media (prefers-reduced-motion: reduce) {
  .settings-btn {
    transition: none;
  }
  .settings-btn:active {
    transform: none;
  }
}
</style>
