<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import CategoryIcon from './CategoryIcon.vue';

const HOLD_MS = 350;
const TAP_FLASH_MS = 1500;

const props = defineProps<{
  tapped?: boolean;
  held?: boolean;
}>();

const emit = defineEmits<{
  tapped: [];
  held: [];
}>();

const PREVIEW_ITEMS = [
  { label: 'Budget', icon: 'pie' },
  { label: 'Savings', icon: 'piggy' },
  { label: 'Stats', icon: 'chart' },
  { label: 'More', icon: 'more' },
] as const;

const localTapped = ref(false);
const localHeld = ref(false);
const previewOpen = ref(false);
const tapFlash = ref(false);
const pressing = ref(false);

let heldThisPress = false;
let holdTimer: number | undefined;
let tapFlashTimer: number | undefined;

const isTapped = computed(() => Boolean(props.tapped) || localTapped.value);
const isHeld = computed(() => Boolean(props.held) || localHeld.value);

const coachState = computed<'flash' | 'tap' | 'hold' | 'done'>(() => {
  if (tapFlash.value) return 'flash';
  if (!isTapped.value) return 'tap';
  if (!isHeld.value) return 'hold';
  return 'done';
});

const coachText = computed(() => {
  switch (coachState.value) {
    case 'flash':
      return 'Log Entry opened! (2 taps to save)';
    case 'tap':
      return '1. Tap the button once';
    case 'hold':
      return '2. Press & hold until the ring fills';
    case 'done':
      return "You've got the Hub!";
  }
});

function clearHoldTimer(): void {
  window.clearTimeout(holdTimer);
  holdTimer = undefined;
}

function clearTapFlashTimer(): void {
  window.clearTimeout(tapFlashTimer);
  tapFlashTimer = undefined;
}

function triggerTapFlash(): void {
  clearTapFlashTimer();
  tapFlash.value = true;
  tapFlashTimer = window.setTimeout(() => {
    tapFlashTimer = undefined;
    tapFlash.value = false;
  }, TAP_FLASH_MS);
}

function handleTapAction(): void {
  if (previewOpen.value) {
    previewOpen.value = false;
    return;
  }
  localTapped.value = true;
  emit('tapped');
  triggerTapFlash();
}

function onPointerDown(e: PointerEvent): void {
  e.preventDefault();
  clearHoldTimer();
  pressing.value = true;
  heldThisPress = false;
  holdTimer = window.setTimeout(() => {
    holdTimer = undefined;
    if (!pressing.value) return;
    heldThisPress = true;
    localHeld.value = true;
    emit('held');
    previewOpen.value = true;
    clearTapFlashTimer();
    tapFlash.value = false;
  }, HOLD_MS);
}

function onPointerUp(): void {
  clearHoldTimer();
  if (!pressing.value) return;
  pressing.value = false;
  if (!heldThisPress) {
    handleTapAction();
  }
  heldThisPress = false;
}

function onPointerCancelOrLeave(): void {
  clearHoldTimer();
  pressing.value = false;
  heldThisPress = false;
}

function onClick(e: MouseEvent): void {
  if (e.detail !== 0) return;
  handleTapAction();
}

function simulateTap(): void {
  previewOpen.value = false;
  localTapped.value = true;
  emit('tapped');
  triggerTapFlash();
}

function simulateHold(): void {
  localHeld.value = true;
  emit('held');
  previewOpen.value = !previewOpen.value;
  clearTapFlashTimer();
  tapFlash.value = false;
}

onBeforeUnmount(() => {
  clearHoldTimer();
  clearTapFlashTimer();
});
</script>

<template>
  <div class="hub-stage">
    <div class="hub-arc-grid" :aria-hidden="!previewOpen">
      <div
        v-for="(item, idx) in PREVIEW_ITEMS"
        :key="item.label"
        class="hub-arc-chip"
        :class="previewOpen ? 'open' : 'closed'"
        :style="{ transitionDelay: `${idx * 35}ms` }"
      >
        <div class="hub-arc-icon">
          <CategoryIcon :name="item.icon" :size="16" />
        </div>
        <span class="hub-arc-label">{{ item.label }}</span>
      </div>
    </div>

    <div
      class="coach-pill"
      :class="coachState === 'flash' || coachState === 'done' ? 'success' : 'accent'"
      role="status"
      aria-live="polite"
    >
      {{ coachText }}
    </div>

    <button
      type="button"
      class="hub-stage-btn"
      :class="{ holding: pressing }"
      aria-label="Practice Hub button: tap once or hold 350ms"
      @pointerdown="onPointerDown"
      @pointerup="onPointerUp"
      @pointerleave="onPointerCancelOrLeave"
      @pointercancel="onPointerCancelOrLeave"
      @click="onClick"
      @contextmenu.prevent
    >
      <svg class="hub-ring-svg" viewBox="0 0 78 78" aria-hidden="true">
        <circle
          class="hub-ring-track"
          cx="39"
          cy="39"
          r="36"
          fill="none"
          stroke-width="3"
        />
        <circle
          class="hub-ring-progress"
          cx="39"
          cy="39"
          r="36"
          fill="none"
          stroke-width="3.5"
          stroke-linecap="round"
        />
      </svg>
      <span class="hub-circle" aria-hidden="true">
        <CategoryIcon :name="previewOpen ? 'x' : 'plus'" :size="24" :stroke-width="2.4" />
      </span>
    </button>

    <div class="fallback-links">
      <button type="button" class="fallback-btn" @click="simulateTap">
        Simulate tap
      </button>
      <span class="fallback-dot" aria-hidden="true">&bull;</span>
      <button type="button" class="fallback-btn" @click="simulateHold">
        Simulate hold
      </button>
    </div>
  </div>
</template>

<style scoped>
.hub-stage {
  background: var(--surface-subtle);
  border-radius: var(--radius-tile);
  padding: 16px;
  min-height: 212px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

.hub-arc-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
}

.hub-arc-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  transition:
    transform 260ms var(--ease-pop),
    opacity 180ms var(--ease-standard);
}

.hub-arc-chip.closed {
  opacity: 0;
  transform: scale(0.4) translateY(16px);
  pointer-events: none;
}

.hub-arc-chip.open {
  opacity: 1;
  transform: scale(1) translateY(0);
}

.hub-arc-icon {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--surface-card);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-card);
  color: var(--color-primary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.hub-arc-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-textDim);
  line-height: 1.2;
}

.coach-pill {
  padding: 6px 12px;
  border-radius: var(--radius-pill);
  font-size: 12px;
  font-weight: 700;
  text-align: center;
  transition:
    background-color 180ms var(--ease-standard),
    color 180ms var(--ease-standard);
}

.coach-pill.accent {
  background: var(--surface-accent-tint);
  color: var(--color-accentText);
}

.coach-pill.success {
  background: var(--surface-success-tint);
  color: var(--color-success);
}

.hub-stage-btn {
  position: relative;
  width: 78px;
  height: 78px;
  min-width: 78px;
  min-height: 78px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
}

.hub-ring-svg {
  position: absolute;
  inset: 0;
  width: 78px;
  height: 78px;
  transform: rotate(-90deg);
  pointer-events: none;
}

.hub-ring-track {
  stroke: var(--color-border);
  opacity: 0.5;
}

.hub-ring-progress {
  stroke: #FFC93E;
  stroke-dasharray: 226.2;
  stroke-dashoffset: 226.2;
  transition: stroke-dashoffset 80ms linear;
}

.hub-stage-btn.holding .hub-ring-progress {
  stroke-dashoffset: 0;
  transition: stroke-dashoffset 350ms linear;
}

.hub-circle {
  width: 62px;
  height: 62px;
  border-radius: 999px;
  background: #152039;
  border: 2.5px solid #FFC93E;
  box-shadow:
    inset 0 0 0 2px rgba(255, 255, 255, 0.14),
    0 8px 18px rgba(16, 23, 37, 0.24);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #FCFCFD;
  transition: transform 140ms var(--ease-pop);
}

.hub-stage-btn.holding .hub-circle,
.hub-stage-btn:active .hub-circle {
  transform: scale(0.91);
}

.fallback-links {
  display: flex;
  align-items: center;
  gap: 8px;
}

.fallback-btn {
  min-height: 44px;
  min-width: 44px;
  padding: 0 8px;
  font-size: 12px;
  font-weight: 700;
  color: var(--color-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.fallback-dot {
  font-size: 12px;
  color: var(--color-textDim);
}

@media (prefers-reduced-motion: reduce) {
  .hub-arc-chip {
    transition-delay: 0ms !important;
    transition-property: opacity !important;
    transition-duration: 120ms !important;
  }

  .hub-arc-chip.closed,
  .hub-arc-chip.open,
  .hub-stage-btn.holding .hub-circle,
  .hub-stage-btn:active .hub-circle {
    transform: none !important;
  }

  .hub-ring-progress,
  .hub-stage-btn.holding .hub-ring-progress,
  .hub-circle,
  .coach-pill {
    transition-duration: 120ms !important;
  }
}
</style>
