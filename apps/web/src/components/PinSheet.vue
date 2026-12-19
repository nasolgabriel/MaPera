<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import PinPad from './PinPad.vue';
import { useSheetGuard } from '../composables/useSheetGuard';

const props = defineProps<{ mode: 'set' | 'verify' | 'change'; title: string; busy?: boolean; error?: string | null }>();
const emit = defineEmits<{ done: [payload: { pin: string; oldPin: string | null }]; close: [] }>();

useSheetGuard(() => emit('close'));

type Step = 'current' | 'new' | 'confirm';

const STEPS: Record<typeof props.mode, Step[]> = {
  set: ['new', 'confirm'],
  verify: ['current'],
  change: ['current', 'new', 'confirm'],
};

const PROMPTS: Record<Step, string> = {
  current: 'Enter your current PIN',
  new: 'Choose a 4-digit PIN',
  confirm: 'Enter it again to confirm',
};

const steps = STEPS[props.mode];
const index = ref(0);
const shake = ref(0);
const mismatch = ref(false);

let oldPin: string | null = null;
let newPin = '';

const step = computed<Step>(() => steps[index.value] ?? 'current');
const prompt = computed(() => (mismatch.value ? 'PINs did not match — start again' : PROMPTS[step.value]));
const warn = computed(() => mismatch.value || (props.error ?? null) !== null);

function reset(): void {
  index.value = 0;
  oldPin = null;
  newPin = '';
  shake.value += 1;
}

watch(
  () => props.error,
  (err, prev) => {
    if (props.mode !== 'change') return;
    if (err === null || err === undefined) return;
    const wasAdvanced = index.value > 0;
    index.value = 0;
    oldPin = null;
    newPin = '';
    if (prev === null || prev === undefined || wasAdvanced) {
      shake.value += 1;
    }
  },
);

function submit(pin: string): void {
  mismatch.value = false;
  const current = step.value;

  if (current === 'current') {
    oldPin = pin;
    if (props.mode === 'verify') {
      emit('done', { pin, oldPin: null });
      shake.value += 1;
      return;
    }
    index.value += 1;
    shake.value += 1;
    return;
  }

  if (current === 'new') {
    newPin = pin;
    index.value += 1;
    shake.value += 1;
    return;
  }

  if (pin !== newPin) {
    mismatch.value = true;
    reset();
    return;
  }
  emit('done', { pin: newPin, oldPin });
  shake.value += 1;
}
</script>

<template>
  <div class="sheet-backdrop" @pointerdown.self="emit('close')">
    <section class="sheet sheet-panel" role="dialog" aria-modal="true" :aria-label="title">
      <h2 class="title">{{ title }}</h2>

      <PinPad :disabled="busy" :shake="shake" @submit="submit" />

      <p class="hint mono" :class="{ warn }">{{ error ?? prompt }}</p>

      <button class="cancel" type="button" @click="emit('close')">Cancel</button>
    </section>
  </div>
</template>

<style scoped>
.sheet {
  align-items: center;
  gap: 16px;
  --pin-key-bg: var(--surface-subtle);
  --pin-key-active-bg: var(--color-border);
  --pin-key-shadow: none;
  --pin-key-border: 1px solid var(--divider-subtle);
}
.title {
  margin: 0;
  align-self: flex-start;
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
.cancel {
  align-self: stretch;
  min-height: 48px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  color: var(--color-textDim);
  font-size: var(--text-base);
  font-weight: 600;
}
</style>
