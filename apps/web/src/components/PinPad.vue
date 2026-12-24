<script lang="ts">
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
</script>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { PIN_LENGTH } from '../domain/lock';

const props = withDefaults(
  defineProps<{
    disabled?: boolean;
    biometric?: boolean;
    biometricLabel?: string;
    shake?: number;
  }>(),
  { disabled: false, biometric: false, biometricLabel: 'Biometrics', shake: 0 },
);

const emit = defineEmits<{ submit: [pin: string]; biometric: [] }>();

const digits = ref('');
const shaking = ref(false);
let shakeTimer: number | undefined;

watch(
  () => props.shake,
  () => {
    digits.value = '';
    shaking.value = true;
    window.clearTimeout(shakeTimer);
    shakeTimer = window.setTimeout(() => {
      shaking.value = false;
    }, 380);
  },
);

onBeforeUnmount(() => {
  window.clearTimeout(shakeTimer);
});

function press(key: string): void {
  if (props.disabled || digits.value.length >= PIN_LENGTH) return;
  digits.value += key;
  if (digits.value.length === PIN_LENGTH) {
    const pin = digits.value;
    emit('submit', pin);
  }
}

function backspace(): void {
  if (props.disabled) return;
  digits.value = digits.value.slice(0, -1);
}
</script>

<template>
  <div class="pad">
    <div class="dots" :class="{ shaking }" role="status" :aria-label="`${digits.length} of ${PIN_LENGTH} digits entered`">
      <span v-for="i in PIN_LENGTH" :key="i" class="dot" :class="{ filled: digits.length >= i }" />
    </div>

    <div class="keys">
      <button
        v-for="key in KEYS"
        :key="key"
        class="key"
        type="button"
        :disabled="disabled"
        @click="press(key)"
      >
        {{ key }}
      </button>

      <button
        v-if="biometric"
        class="key ghost"
        type="button"
        :disabled="disabled"
        :aria-label="`Unlock with ${biometricLabel}`"
        @click="emit('biometric')"
      >
        <svg
          class="glyph"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
          <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
          <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
          <path d="M2 12a10 10 0 0 1 18-6" />
          <path d="M2 16h.01" />
          <path d="M21.8 16c.2-2 .131-5.354 0-6" />
          <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
          <path d="M8.65 22c.21-.66.45-1.32.57-2" />
          <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
        </svg>
      </button>
      <span v-else class="spacer" />

      <button class="key" type="button" :disabled="disabled" @click="press('0')">0</button>

      <button
        class="key ghost"
        type="button"
        aria-label="Delete last digit"
        :disabled="disabled || digits.length === 0"
        @click="backspace"
      >
        <svg
          class="glyph"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M21 5H8.5L2 12l6.5 7H21a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z" />
          <path d="m17 9-5 6" />
          <path d="m12 9 5 6" />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.pad {
  width: 100%;
  max-width: 312px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
}
.dots {
  display: flex;
  gap: 16px;
  min-height: 14px;
}
.dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--color-border);
  transition: background-color var(--dur-press) var(--ease-standard),
    transform var(--dur-press) var(--ease-pop);
}
.dot.filled {
  background: var(--color-primary);
  transform: scale(1.12);
}
.dots.shaking {
  animation: shake 380ms var(--ease-standard);
}
@keyframes shake {
  0%,
  100% {
    transform: translateX(0);
  }
  20% {
    transform: translateX(-7px);
  }
  40% {
    transform: translateX(7px);
  }
  60% {
    transform: translateX(-4px);
  }
  80% {
    transform: translateX(4px);
  }
}
.keys {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: clamp(10px, 1.5dvh, 12px);
}
.key {
  height: clamp(56px, 8dvh, 68px);
  min-height: 56px;
  border-radius: var(--radius-tile);
  background: var(--pin-key-bg, var(--surface-card));
  box-shadow: var(--pin-key-shadow, var(--shadow-card));
  border: var(--pin-key-border, var(--key-border));
  color: var(--color-text);
  font-family: 'Spline Sans Mono', monospace;
  font-variant-numeric: tabular-nums;
  font-size: clamp(22px, 3dvh, 26px);
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard);
}
.key:active:not(:disabled) {
  transform: scale(0.95);
  background: var(--pin-key-active-bg, var(--surface-subtle));
}
.key:disabled {
  opacity: 0.45;
}
.key.ghost {
  background: transparent;
  box-shadow: none;
  border: 1.5px solid var(--color-border);
  color: var(--color-primary);
}
.key.ghost:active:not(:disabled) {
  background: var(--color-muted);
}
.spacer {
  min-width: 0;
}
.glyph {
  width: 26px;
  height: 26px;
}
@media (prefers-reduced-motion: reduce) {
  .dot,
  .key {
    transition: none;
  }
  .dots.shaking {
    animation: none;
  }
  .key:active:not(:disabled),
  .dot.filled {
    transform: none;
  }
}
</style>
