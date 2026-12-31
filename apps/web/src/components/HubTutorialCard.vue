<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useNavStore } from '../stores/nav';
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

const nav = useNavStore();

const HUB_PREVIEW_ITEMS = [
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

const holdEnabled = computed(() => nav.plusHoldAction !== 'none');
const isTapped = computed(() => Boolean(props.tapped) || localTapped.value);
const isHeld = computed(() => Boolean(props.held) || localHeld.value);

const practiceAriaLabel = computed(() =>
  holdEnabled.value
    ? `Practice + button: tap to log or hold 350ms for ${nav.holdOption.label}`
    : 'Practice + button: tap to log',
);

const coachState = computed<'flash' | 'tap' | 'hold' | 'done'>(() => {
  if (tapFlash.value) return 'flash';
  if (!isTapped.value) return 'tap';
  if (holdEnabled.value && !isHeld.value) return 'hold';
  return 'done';
});

const coachText = computed(() => {
  switch (coachState.value) {
    case 'flash':
      return 'Log Entry opened.';
    case 'tap':
      return '1. Tap + once to log';
    case 'hold':
      return `2. Press & hold + for ${nav.holdOption.label}`;
    case 'done':
      return holdEnabled.value ? 'Both gestures work.' : 'Tap works · Hold shortcut is off.';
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
  if (!holdEnabled.value) return;
  holdTimer = window.setTimeout(() => {
    holdTimer = undefined;
    if (!pressing.value || !holdEnabled.value) return;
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
  if (!holdEnabled.value) return;
  localHeld.value = true;
  emit('held');
  previewOpen.value = !previewOpen.value;
  clearTapFlashTimer();
  tapFlash.value = false;
}

watch(
  () => nav.plusHoldAction,
  (next) => {
    if (next === 'none') {
      clearHoldTimer();
      pressing.value = false;
      heldThisPress = false;
      previewOpen.value = false;
    }
  },
);

onMounted(() => {
  nav.hydrate();
});

onBeforeUnmount(() => {
  clearHoldTimer();
  clearTapFlashTimer();
});
</script>

<template>
  <div class="hub-stage">
    <div class="gesture-status" aria-hidden="true">
      <span class="check-badge" :class="{ done: isTapped }">
        <CategoryIcon v-if="isTapped" name="check" :size="12" />
        <span v-else>1.</span>
        <span>Tap: Log</span>
      </span>
      <span
        class="check-badge"
        :class="{
          done: holdEnabled && isHeld,
          off: !holdEnabled,
        }"
      >
        <CategoryIcon v-if="holdEnabled && isHeld" name="check" :size="12" />
        <span v-else-if="!holdEnabled">&mdash;</span>
        <span v-else>2.</span>
        <span>Hold: {{ nav.holdOption.label }}</span>
      </span>
    </div>

    <div class="preview-slot">
      <div
        v-if="nav.plusHoldAction === 'hub'"
        class="hub-arc-grid"
        :aria-hidden="!previewOpen"
      >
        <div
          v-for="(item, idx) in HUB_PREVIEW_ITEMS"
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
        v-else-if="holdEnabled"
        class="shortcut-preview"
        :class="previewOpen ? 'open' : 'closed'"
        :aria-hidden="!previewOpen"
      >
        <span class="shortcut-preview-icon" aria-hidden="true">
          <CategoryIcon :name="nav.holdOption.icon" :size="18" />
        </span>
        <div class="shortcut-preview-copy">
          <span class="shortcut-preview-title">{{ nav.holdOption.label }} opened</span>
          <span class="shortcut-preview-sub">{{ nav.holdOption.subtitle }}</span>
        </div>
      </div>

      <div v-else class="shortcut-off-note">
        Hold shortcut is off · tap + to log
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

    <div class="mini-dock">
      <div class="mini-tab active" aria-hidden="true">
        <CategoryIcon name="pie" :size="17" :stroke-width="2.1" />
        <span>Budget</span>
      </div>
      <div class="mini-tab" aria-hidden="true">
        <CategoryIcon name="piggy" :size="17" :stroke-width="1.75" />
        <span>Savings</span>
      </div>

      <button
        type="button"
        class="hub-stage-btn"
        :class="{ holding: pressing && holdEnabled }"
        :aria-label="practiceAriaLabel"
        @pointerdown="onPointerDown"
        @pointerup="onPointerUp"
        @pointerleave="onPointerCancelOrLeave"
        @pointercancel="onPointerCancelOrLeave"
        @click="onClick"
        @contextmenu.prevent
      >
        <svg v-if="holdEnabled" class="hub-ring-svg" viewBox="0 0 56 56" aria-hidden="true">
          <circle
            class="hub-ring-track"
            cx="28"
            cy="28"
            r="26"
            fill="none"
            stroke-width="2.5"
          />
          <circle
            class="hub-ring-progress"
            cx="28"
            cy="28"
            r="26"
            fill="none"
            stroke-width="2.75"
            stroke-linecap="round"
          />
        </svg>
        <span
          class="hub-circle"
          :class="[nav.plusStyle, { open: previewOpen && nav.plusHoldAction === 'hub' }]"
          aria-hidden="true"
        >
          <CategoryIcon
            :name="previewOpen && nav.plusHoldAction === 'hub' ? 'x' : 'plus'"
            :size="22"
            :stroke-width="2.5"
          />
        </span>
      </button>

      <div class="mini-tab" aria-hidden="true">
        <CategoryIcon name="chart" :size="17" :stroke-width="1.75" />
        <span>Stats</span>
      </div>
      <div class="mini-tab" aria-hidden="true">
        <CategoryIcon name="grid" :size="17" :stroke-width="1.75" />
        <span>Menu</span>
      </div>
    </div>

    <div class="fallback-links">
      <button type="button" class="fallback-btn" @click="simulateTap">
        Simulate tap
      </button>
      <template v-if="holdEnabled">
        <span class="fallback-dot" aria-hidden="true">&bull;</span>
        <button type="button" class="fallback-btn" @click="simulateHold">
          Simulate hold
        </button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.hub-stage {
  background: var(--surface-subtle);
  border: 1px solid var(--divider-subtle);
  border-radius: var(--radius-card);
  padding: 12px 12px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.gesture-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.check-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--surface-card);
  color: var(--color-textDim);
  font-size: 11px;
  font-weight: 700;
  line-height: 1.2;
}

.check-badge.done {
  background: var(--surface-success-tint);
  color: var(--color-success);
}

.check-badge.off {
  opacity: 0.65;
}

.preview-slot {
  width: 100%;
  min-height: 54px;
  display: flex;
  align-items: center;
  justify-content: center;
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
  transform: scale(0.4) translateY(14px);
  pointer-events: none;
}

.hub-arc-chip.open {
  opacity: 1;
  transform: scale(1) translateY(0);
}

.hub-arc-icon {
  width: 36px;
  height: 36px;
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
  font-size: 11px;
  font-weight: 600;
  color: var(--color-textDim);
  line-height: 1.2;
}

.shortcut-preview {
  width: 100%;
  padding: 9px 12px;
  border-radius: 14px;
  background: var(--surface-card);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-card);
  display: flex;
  align-items: center;
  gap: 10px;
  transition:
    transform 220ms var(--ease-pop),
    opacity 160ms var(--ease-standard);
}

.shortcut-preview.closed {
  opacity: 0;
  transform: scale(0.92) translateY(8px);
  pointer-events: none;
}

.shortcut-preview.open {
  opacity: 1;
  transform: scale(1) translateY(0);
}

.shortcut-preview-icon {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  flex: none;
  background: var(--surface-accent-tint);
  color: var(--color-accentText);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.shortcut-preview-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.shortcut-preview-title {
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-text);
  line-height: 1.25;
}

.shortcut-preview-sub {
  font-size: 12px;
  color: var(--color-textDim);
  line-height: 1.3;
}

.shortcut-off-note {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-textDim);
  text-align: center;
  padding: 6px 12px;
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

.mini-dock {
  width: 100%;
  height: 64px;
  padding: 7px 8px;
  border-radius: 999px;
  background: var(--surface-card);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-card);
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 58px minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: 2px;
  box-sizing: border-box;
}

.mini-tab {
  min-width: 0;
  height: 48px;
  border-radius: 999px;
  color: var(--color-textDim);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  user-select: none;
}

.mini-tab.active {
  background: rgba(30, 58, 110, 0.09);
  color: var(--color-primary);
  font-weight: 700;
}

:root[data-theme='dark'] .mini-tab.active {
  background: rgba(127, 163, 224, 0.14);
}

.hub-stage-btn {
  position: relative;
  width: 58px;
  height: 48px;
  min-width: 58px;
  min-height: 48px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
}

.hub-ring-svg {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 56px;
  height: 56px;
  transform: translate(-50%, -50%) rotate(-90deg);
  pointer-events: none;
}

.hub-ring-track {
  stroke: var(--color-border);
  opacity: 0.45;
}

.hub-ring-progress {
  stroke: var(--color-accent);
  stroke-dasharray: 163.36;
  stroke-dashoffset: 163.36;
  transition: stroke-dashoffset 80ms linear;
}

.hub-stage-btn.holding .hub-ring-progress {
  stroke-dashoffset: 0;
  transition: stroke-dashoffset 350ms linear;
}

.hub-circle {
  width: 48px;
  height: 48px;
  border-radius: 999px;
  border: 1.5px solid transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    transform 140ms var(--ease-pop),
    background-color 160ms ease,
    border-color 160ms ease;
}

.hub-circle.gold {
  background: var(--color-accent);
  border-color: transparent;
  color: var(--color-onAccent);
  box-shadow: 0 6px 14px rgba(246, 181, 30, 0.28);
}

.hub-circle.navy {
  background: #243350;
  border-color: rgba(255, 201, 62, 0.45);
  color: #FFC93E;
  box-shadow: 0 6px 14px rgba(10, 15, 26, 0.26);
}

.hub-circle.open {
  background: #243350;
  color: #F8FAFC;
  border-color: rgba(255, 201, 62, 0.45);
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
  .hub-arc-chip,
  .shortcut-preview {
    transition-delay: 0ms !important;
    transition-property: opacity !important;
    transition-duration: 120ms !important;
  }

  .hub-arc-chip.closed,
  .hub-arc-chip.open,
  .shortcut-preview.closed,
  .shortcut-preview.open,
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
