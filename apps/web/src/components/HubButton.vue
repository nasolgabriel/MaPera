<script setup lang="ts">
// Tap opens /log; 350ms hold opens the grouped navigation hub.
// Renders as a 62px navy circle with a saffron rim when closed and a ✕ button when open.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { registerDismiss, sheetOpen } from '../composables/useSheetGuard';
import CategoryIcon from './CategoryIcon.vue';

const HOLD_MS = 350;

interface HubItem {
  routeName: string;
  label: string;
  icon: string;
}

const MAIN_MODULES: readonly HubItem[] = [
  { routeName: 'budget', label: 'Budget', icon: 'pie' },
  { routeName: 'savings', label: 'Savings', icon: 'piggy' },
  { routeName: 'stats', label: 'Stats', icon: 'chart' },
  { routeName: 'more', label: 'More', icon: 'more' },
];

const MONEY_SHORTCUTS: readonly HubItem[] = [
  { routeName: 'log', label: 'Log Entry', icon: 'receipt' },
  { routeName: 'caps', label: 'Budget Caps', icon: 'sliders' },
  { routeName: 'accounts', label: 'Accounts', icon: 'wallet' },
  { routeName: 'growth', label: 'Growth', icon: 'sparkles' },
];

const TOOL_SHORTCUTS: readonly HubItem[] = [
  { routeName: 'discounts', label: 'Fare Discount', icon: 'percent' },
  { routeName: 'items', label: 'Saved Items', icon: 'bookmark' },
  { routeName: 'card', label: 'Card Health', icon: 'card' },
  { routeName: 'lock', label: 'App Lock', icon: 'shield' },
];

const router = useRouter();
const route = useRoute();
const store = useLedgerStore();

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'radio',
  'range',
  'file',
  'submit',
  'reset',
  'hidden',
]);

function isTextInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLTextAreaElement) return !target.disabled && !target.readOnly;
  if (target instanceof HTMLInputElement) {
    if (target.disabled || target.readOnly) return false;
    return !NON_TEXT_INPUT_TYPES.has(target.type.toLowerCase());
  }
  return target.isContentEditable;
}

const inputFocused = ref(false);
const viewportShrunk = ref(false);
const keyboardOpen = computed(() => inputFocused.value || viewportShrunk.value);

const visible = computed(
  () =>
    !sheetOpen.value &&
    !keyboardOpen.value &&
    !(route.name === 'backup' && route.query.from === 'onboarding') &&
    [
      'budget',
      'savings',
      'stats',
      'more',
      'caps',
      'card',
      'items',
      'accounts',
      'discounts',
      'growth',
      'lock',
      'backup',
    ].includes(String(route.name)),
);

const open = ref(false);
const highlighted = ref<string | null>(null);
const pressing = ref(false);
let holdTimer: number | undefined;
let blurTimer: number | undefined;
let bloomedThisPress = false;
let unregisterHubDismiss: (() => void) | null = null;
let baseViewportHeight = 0;
let lastViewportWidth = 0;

function isCurrent(routeName: string): boolean {
  return String(route.name) === routeName;
}

function destinationAt(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y)?.closest('[data-route]');
  return el?.getAttribute('data-route') ?? null;
}

function go(name: string): void {
  open.value = false;
  highlighted.value = null;
  void router.push({ name });
}

function close(): void {
  open.value = false;
  highlighted.value = null;
}

function onPointerDown(e: PointerEvent): void {
  if (!visible.value) return;
  window.clearTimeout(holdTimer);
  holdTimer = undefined;
  pressing.value = true;
  bloomedThisPress = false;
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  holdTimer = window.setTimeout(() => {
    holdTimer = undefined;
    if (!visible.value) return;
    open.value = !open.value;
    bloomedThisPress = true;
    if (open.value) navigator.vibrate?.(12);
  }, HOLD_MS);
}

function onPointerMove(e: PointerEvent): void {
  if (!pressing.value || !open.value) return;
  highlighted.value = destinationAt(e.clientX, e.clientY);
}

function onPointerUp(e: PointerEvent): void {
  window.clearTimeout(holdTimer);
  holdTimer = undefined;
  if (!pressing.value) return;
  pressing.value = false;
  if (bloomedThisPress) {
    const target = destinationAt(e.clientX, e.clientY);
    if (target) go(target);
    else highlighted.value = null;
  } else if (open.value) {
    close();
  } else {
    void router.push('/log');
  }
}

function onPointerCancel(): void {
  window.clearTimeout(holdTimer);
  holdTimer = undefined;
  pressing.value = false;
  bloomedThisPress = false;
  highlighted.value = null;
}

/** Keyboard activation (Enter/Space) arrives as a click with detail 0. */
function onClick(e: MouseEvent): void {
  if (e.detail !== 0) return;
  if (open.value) close();
  else void router.push('/log');
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && open.value) close();
}

function onFocusIn(e: FocusEvent): void {
  if (!isTextInput(e.target)) return;
  window.clearTimeout(blurTimer);
  blurTimer = undefined;
  inputFocused.value = true;
}

function onFocusOut(e: FocusEvent): void {
  if (isTextInput(e.relatedTarget)) return;
  window.clearTimeout(blurTimer);
  blurTimer = window.setTimeout(() => {
    blurTimer = undefined;
    inputFocused.value = isTextInput(document.activeElement);
  }, 80);
}

function onViewportResize(): void {
  const vp = window.visualViewport;
  if (!vp) return;
  if (Math.abs(vp.width - lastViewportWidth) > 50) {
    lastViewportWidth = vp.width;
    baseViewportHeight = vp.height;
    viewportShrunk.value = false;
    return;
  }
  if (vp.height > baseViewportHeight) {
    baseViewportHeight = vp.height;
  }
  viewportShrunk.value = baseViewportHeight - vp.height > 140;
}

watch(open, (isOpen) => {
  unregisterHubDismiss?.();
  unregisterHubDismiss = isOpen ? registerDismiss(close) : null;
});

watch(visible, (v) => {
  if (!v) {
    window.clearTimeout(holdTimer);
    holdTimer = undefined;
    pressing.value = false;
    bloomedThisPress = false;
    close();
  }
});

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('focusout', onFocusOut);
  if (window.visualViewport) {
    baseViewportHeight = window.visualViewport.height;
    lastViewportWidth = window.visualViewport.width;
    window.visualViewport.addEventListener('resize', onViewportResize);
  }
  if (!store.loaded) void store.load();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  document.removeEventListener('focusin', onFocusIn);
  document.removeEventListener('focusout', onFocusOut);
  window.visualViewport?.removeEventListener('resize', onViewportResize);
  window.clearTimeout(holdTimer);
  holdTimer = undefined;
  window.clearTimeout(blurTimer);
  blurTimer = undefined;
  unregisterHubDismiss?.();
  unregisterHubDismiss = null;
});
</script>

<template>
  <div v-if="visible">
    <Transition name="hub-overlay">
      <div
        v-if="open"
        class="hub-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Navigation hub"
        @click.self="close"
      >
        <div class="hub-sheet">
          <div class="hub-sheet-top">
            <span class="hub-brand">MaPera Hub</span>
            <button type="button" class="hub-dismiss" aria-label="Close menu" @click="close">✕</button>
          </div>

          <!-- Group 1: Primary Modules -->
          <section class="hub-group">
            <h2 class="hub-group-title">Modules</h2>
            <div class="hub-grid">
              <button
                v-for="item in MAIN_MODULES"
                :key="item.routeName"
                type="button"
                class="hub-tile"
                :class="{ current: isCurrent(item.routeName), hot: highlighted === item.routeName }"
                :data-route="item.routeName"
                :aria-label="item.label"
                @click="go(item.routeName)"
              >
                <span class="hub-circle">
                  <CategoryIcon :name="item.icon" :size="21" :stroke-width="1.9" />
                </span>
                <span class="hub-tile-label">{{ item.label }}</span>
              </button>
            </div>
          </section>

          <!-- Group 2: Money & Budgets -->
          <section class="hub-group">
            <h2 class="hub-group-title">Manage Money</h2>
            <div class="hub-grid">
              <button
                v-for="item in MONEY_SHORTCUTS"
                :key="item.routeName"
                type="button"
                class="hub-tile"
                :class="{ current: isCurrent(item.routeName), hot: highlighted === item.routeName }"
                :data-route="item.routeName"
                :aria-label="item.label"
                @click="go(item.routeName)"
              >
                <span class="hub-circle">
                  <CategoryIcon :name="item.icon" :size="20" :stroke-width="1.85" />
                </span>
                <span class="hub-tile-label">{{ item.label }}</span>
              </button>
            </div>
          </section>

          <!-- Group 3: Tools & Security -->
          <section class="hub-group">
            <h2 class="hub-group-title">Tools &amp; Security</h2>
            <div class="hub-grid">
              <button
                v-for="item in TOOL_SHORTCUTS"
                :key="item.routeName"
                type="button"
                class="hub-tile"
                :class="{ current: isCurrent(item.routeName), hot: highlighted === item.routeName }"
                :data-route="item.routeName"
                :aria-label="item.label"
                @click="go(item.routeName)"
              >
                <span class="hub-circle">
                  <CategoryIcon :name="item.icon" :size="20" :stroke-width="1.85" />
                </span>
                <span class="hub-tile-label">{{ item.label }}</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </Transition>

    <div class="hub-wrap" data-tour-id="hub" :class="{ open }">
      <button
        class="hub"
        :class="{ open, pressing: pressing && !open }"
        :aria-label="open ? 'Close navigation hub' : 'Log a transaction. Hold for module navigation.'"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
        @click="onClick"
        @contextmenu.prevent
      >
        <svg class="hub-ring" viewBox="0 0 62 62" aria-hidden="true">
          <circle class="hub-ring-fill" cx="31" cy="31" r="29.5" pathLength="100" />
        </svg>
        <span class="hub-icon-wrap" aria-hidden="true">
          <CategoryIcon name="plus" :size="22" :stroke-width="2.5" class="hub-plus" />
          <span class="hub-sub">Log</span>
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.hub-overlay {
  position: fixed;
  inset: 0;
  z-index: 45;
  background: rgba(13, 19, 32, 0.95);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: calc(14px + var(--safe-top)) 16px calc(120px + var(--safe-bottom));
  display: flex;
  justify-content: center;
}

.hub-sheet {
  width: 100%;
  max-width: 456px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  transform-origin: bottom center;
}

.hub-sheet-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 4px 4px;
}

.hub-brand {
  font-size: var(--text-base);
  font-weight: 700;
  color: #93A1B8;
  letter-spacing: 0.02em;
}

.hub-dismiss {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  color: #F8FAFC;
  font-size: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard);
}

.hub-dismiss:active {
  transform: scale(0.92);
  background: rgba(255, 255, 255, 0.16);
}

.hub-group {
  background: #172135;
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 20px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.hub-group-title {
  margin: 0;
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  font-size: var(--text-md);
  font-weight: 700;
  color: #F8FAFC;
}

.hub-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px 6px;
}

.hub-tile {
  min-width: 0;
  min-height: 76px;
  padding: 4px 2px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  color: #E7ECF5;
  text-align: center;
}

.hub-circle {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: #243350;
  color: #F8FAFC;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color 150ms ease,
    color 150ms ease;
}

.hub-tile:active .hub-circle {
  transform: scale(0.93);
}

.hub-tile.current .hub-circle,
.hub-tile.hot .hub-circle {
  background: #FFC93E;
  color: #131D33;
}

.hub-tile.hot .hub-circle {
  transform: scale(1.08);
  transition:
    transform 180ms var(--ease-spring),
    background-color 150ms ease,
    color 150ms ease;
}

.hub-tile-label {
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.2;
  color: #D6DFEE;
}

.hub-tile.current .hub-tile-label,
.hub-tile.hot .hub-tile-label {
  color: #FFC93E;
  font-weight: 700;
}

.hub-overlay-enter-active {
  transition: opacity 280ms var(--ease-out-expo);
}
.hub-overlay-leave-active {
  transition: opacity 160ms var(--ease-in-out-fast);
}
.hub-overlay-enter-from,
.hub-overlay-leave-to {
  opacity: 0;
}

.hub-overlay-enter-active .hub-sheet {
  transition:
    transform 240ms var(--ease-out-expo),
    opacity 220ms var(--ease-out-expo);
}
.hub-overlay-leave-active .hub-sheet {
  transition:
    transform 160ms var(--ease-in-out-fast),
    opacity 160ms var(--ease-in-out-fast);
}
.hub-overlay-enter-from .hub-sheet,
.hub-overlay-leave-to .hub-sheet {
  opacity: 0;
  transform: translateY(28px) scale(0.96);
}

.hub-overlay-enter-active .hub-group {
  transition:
    opacity 210ms var(--ease-out-expo),
    transform 210ms var(--ease-out-expo);
}
.hub-overlay-enter-active .hub-group:nth-of-type(1) {
  transition-delay: 0ms;
}
.hub-overlay-enter-active .hub-group:nth-of-type(2) {
  transition-delay: 35ms;
}
.hub-overlay-enter-active .hub-group:nth-of-type(3) {
  transition-delay: 70ms;
}
.hub-overlay-enter-from .hub-group {
  opacity: 0;
  transform: translateY(12px);
}
.hub-overlay-leave-active .hub-group {
  transition: none;
  transition-delay: 0ms;
}

/* Floating Bottom-Center Button */
.hub-wrap {
  position: fixed;
  bottom: calc(20px + var(--safe-bottom));
  left: 50%;
  transform: translateX(-50%);
  z-index: 50;
  width: 62px;
  height: 62px;
}

.hub {
  position: absolute;
  inset: 0;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border-radius: 50%;
  background: #152039;
  border: 1.5px solid rgba(255, 201, 62, 0.28);
  box-shadow:
    0 0 14px rgba(255, 201, 62, 0.14),
    0 10px 26px rgba(16, 23, 37, 0.32);
  color: #FFFFFF;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color 180ms ease,
    border-color 180ms ease,
    box-shadow 180ms ease;
}

.hub.open {
  background: #243350;
  border-color: rgba(255, 201, 62, 0.38);
  box-shadow:
    0 0 0 6px rgba(255, 201, 62, 0.09),
    0 0 22px rgba(255, 201, 62, 0.2),
    0 10px 26px rgba(0, 0, 0, 0.42);
}

.hub:active {
  transform: scale(0.93);
}

.hub.pressing {
  transform: scale(0.92);
  border-color: rgba(255, 201, 62, 0.55);
  box-shadow:
    0 0 18px rgba(255, 201, 62, 0.32),
    0 8px 20px rgba(16, 23, 37, 0.38);
}

.hub-ring {
  position: absolute;
  inset: -1.5px;
  width: calc(100% + 3px);
  height: calc(100% + 3px);
  pointer-events: none;
  transform: rotate(-90deg);
}

.hub-ring-fill {
  fill: none;
  stroke: #FFC93E;
  stroke-width: 3;
  stroke-linecap: round;
  stroke-dasharray: 100;
  stroke-dashoffset: 100;
  opacity: 0;
  transition: none;
}

.hub.pressing .hub-ring-fill {
  opacity: 1;
  stroke-dashoffset: 0;
  transition: stroke-dashoffset 350ms linear;
}

.hub-icon-wrap {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.hub-plus {
  color: #FFC93E;
  transform: translateY(-5px);
  transform-origin: center;
  transition:
    transform 240ms var(--ease-out-expo),
    color 240ms var(--ease-out-expo);
}

.hub.open .hub-plus {
  transform: translateY(0) rotate(45deg);
  color: #F8FAFC;
}

.hub-sub {
  position: absolute;
  bottom: 11px;
  left: 0;
  right: 0;
  text-align: center;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1;
  color: rgba(255, 255, 255, 0.86);
  transition:
    opacity 160ms var(--ease-out-expo),
    transform 160ms var(--ease-out-expo);
}

.hub.open .hub-sub {
  opacity: 0;
  transform: translateY(4px) scale(0.8);
}

@media (prefers-reduced-motion: reduce) {
  .hub.pressing,
  .hub:active,
  .hub-tile:active .hub-circle,
  .hub-tile.hot .hub-circle,
  .hub-dismiss:active,
  .hub-overlay-enter-from .hub-sheet,
  .hub-overlay-leave-to .hub-sheet,
  .hub-overlay-enter-from .hub-group,
  .hub.open .hub-sub {
    transform: none !important;
  }

  .hub-overlay-enter-active .hub-group {
    transition-delay: 0ms !important;
  }

  .hub-overlay-leave-active .hub-group {
    transition: none !important;
  }

  .hub-overlay-enter-active,
  .hub-overlay-leave-active,
  .hub-overlay-enter-active .hub-sheet,
  .hub-overlay-leave-active .hub-sheet,
  .hub-overlay-enter-active .hub-group,
  .hub,
  .hub-ring-fill,
  .hub-plus,
  .hub-sub,
  .hub-circle,
  .hub-dismiss {
    transition-property: opacity, background-color, color, border-color !important;
    transition-duration: 120ms !important;
  }
}
</style>
