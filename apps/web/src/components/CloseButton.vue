<script setup lang="ts">
import { useRouter } from 'vue-router';
import CategoryIcon from './CategoryIcon.vue';

const props = withDefaults(
  defineProps<{
    to?: string;
    label?: string;
  }>(),
  { to: '/', label: 'Close to Home' },
);

const router = useRouter();

function close(): void {
  void router.push(props.to);
}
</script>

<template>
  <button type="button" class="close-btn" :aria-label="label" @click="close">
    <CategoryIcon name="x" :size="18" :stroke-width="2" />
  </button>
</template>

<style scoped>
.close-btn {
  flex: none;
  margin-left: auto;
  margin-right: -8px;
  width: 44px;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  border-radius: 50%;
  background: transparent;
  color: var(--color-textDim);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard),
    color var(--dur-press) var(--ease-standard);
}

.close-btn:active {
  transform: scale(0.92);
  background: var(--color-muted);
  color: var(--color-text);
}

@media (prefers-reduced-motion: reduce) {
  .close-btn {
    transition: none;
  }
  .close-btn:active {
    transform: none;
  }
}
</style>
