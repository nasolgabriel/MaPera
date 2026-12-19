<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import PinPad from './PinPad.vue';
import { useLockStore } from '../stores/lock';
import { formatCooldown } from '../domain/lock';

const lock = useLockStore();
const shake = ref(0);

const countdown = computed(() => formatCooldown(lock.cooldownLeftMs));

const hint = computed(() => {
  if (lock.throttled) return `Too many attempts · try again in ${countdown.value}`;
  if (lock.error !== null) return lock.error;
  if (lock.biometricOffered) return `${lock.biometricLabel} or PIN opens instantly`;
  return 'Enter your PIN';
});

async function submit(pin: string): Promise<void> {
  if (!(await lock.unlockWithPin(pin))) shake.value += 1;
}

async function useBiometric(): Promise<void> {
  if (!(await lock.unlockWithBiometric())) shake.value += 1;
}

onMounted(() => {
  if (lock.biometricOffered) void useBiometric();
});
</script>

<template>
  <div class="lock" role="dialog" aria-modal="true" aria-label="MaPera is locked">
    <div class="spacer-top" />

    <div class="mark" aria-hidden="true">₱</div>
    <h1 class="wordmark">MaPera</h1>

    <PinPad
      :disabled="lock.busy || lock.throttled"
      :biometric="lock.biometricOffered"
      :biometric-label="lock.biometricLabel"
      :shake="shake"
      @submit="submit"
      @biometric="useBiometric"
    />

    <p class="hint mono" :class="{ warn: lock.throttled || lock.error !== null }">{{ hint }}</p>

    <div class="spacer-bottom" />
  </div>
</template>

<style scoped>
.lock {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: var(--surface-canvas);
  padding: calc(16px + var(--safe-top)) 16px calc(16px + var(--safe-bottom));
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.spacer-top {
  flex: 0.6;
  min-height: 12px;
}
.spacer-bottom {
  flex: 1;
}
.mark {
  flex: none;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: var(--color-primary);
  box-shadow: 0 0 0 3px var(--color-accent);
  color: var(--color-accent);
  font-weight: 800;
  font-size: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.wordmark {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 800;
}
.hint {
  margin: 0;
  min-height: 18px;
  font-size: var(--text-sm);
  text-align: center;
  color: var(--color-textDim);
}
.hint.warn {
  color: var(--color-danger);
}
.lock-fade-enter-active .mark {
  transition:
    transform 220ms var(--ease-out-expo),
    opacity 220ms var(--ease-out-expo);
}
.lock-fade-enter-from .mark {
  opacity: 0;
  transform: scale(0.92);
}

@media (prefers-reduced-motion: reduce) {
  .lock-fade-enter-from .mark {
    transform: none !important;
  }
  .lock-fade-enter-active .mark {
    transition-property: opacity !important;
    transition-duration: 120ms !important;
  }
}
</style>
