<script setup lang="ts">
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

const emit = defineEmits<{
  key: [value: string];
  backspace: [];
}>();
</script>

<template>
  <div class="keypad">
    <button
      v-for="d in DIGITS"
      :key="d"
      type="button"
      class="key"
      @click="emit('key', d)"
    >
      {{ d }}
    </button>
    <button
      type="button"
      class="key key-muted"
      aria-label="Decimal point"
      @click="emit('key', '.')"
    >
      .
    </button>
    <button type="button" class="key" @click="emit('key', '0')">0</button>
    <button
      type="button"
      class="key key-muted"
      aria-label="Backspace"
      @click="emit('backspace')"
    >
      ⌫
    </button>
  </div>
</template>

<style scoped>
.keypad {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: clamp(6px, 1dvh, 10px);
}

.key {
  height: clamp(44px, 6dvh, 54px);
  min-height: 44px;
  border-radius: var(--radius-tile);
  background: var(--surface-card);
  box-shadow: var(--shadow-card);
  border: var(--key-border);
  color: var(--color-text);
  font-family: 'Spline Sans Mono', monospace;
  font-variant-numeric: tabular-nums;
  font-size: clamp(20px, 2.7dvh, 24px);
  font-weight: 600;
  transition: transform var(--dur-press) var(--ease-standard), background-color 120ms ease;
}

.key:active {
  transform: scale(0.96);
  background: var(--surface-subtle);
}

.key-muted {
  background: var(--surface-subtle);
  color: var(--color-textDim);
}

@media (prefers-reduced-motion: reduce) {
  .key {
    animation: none;
    transition: none;
  }

  .key:active {
    transform: none !important;
  }
}
</style>
