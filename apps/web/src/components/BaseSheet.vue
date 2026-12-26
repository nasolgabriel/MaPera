<script setup lang="ts">
import { computed } from 'vue';
import { useSheetGuard } from '../composables/useSheetGuard';

const props = withDefaults(
  defineProps<{
    'aria-label': string;
    panelClass?: string;
  }>(),
  { panelClass: 'sheet' },
);

const emit = defineEmits<{ close: [] }>();

const dialogLabel = computed(
  () => (props as unknown as { ariaLabel?: string }).ariaLabel ?? props['aria-label'],
);

useSheetGuard(() => emit('close'));
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section
      :class="[panelClass, 'sheet-panel']"
      role="dialog"
      aria-modal="true"
      :aria-label="dialogLabel"
    >
      <slot />
    </section>
    <slot name="overlay" />
  </div>
</template>