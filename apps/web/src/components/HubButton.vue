<script lang="ts">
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

const MENU_CHILD_ROUTES = new Set([
  'more',
  'accounts',
  'caps',
  'growth',
  'discounts',
  'items',
  'card',
  'lock',
  'backup',
  'support',
]);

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
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { useNavStore } from '../stores/nav';
import { registerDismiss, sheetOpen } from '../composables/useSheetGuard';
import { isHubRoute } from '../router/backMap';
import CategoryIcon from './CategoryIcon.vue';

const router = useRouter();
const route = useRoute();
const store = useLedgerStore();
const nav = useNavStore();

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
    (route.meta.showHub ?? isHubRoute(route.name)),
);

const open = ref(false);
const pressing = ref(false);
let holdTimer: number | undefined;
let blurTimer: number | undefined;
let heldThisPress = false;
let unregisterHubDismiss: (() => void) | null = null;
let baseViewportHeight = 0;
let lastViewportWidth = 0;

const holdEnabled = computed(() => nav.plusHoldAction !== 'none');

const plusAriaLabel = computed(() => {
  if (open.value) return 'Close navigation hub';
  if (!holdEnabled.value) return 'Log a transaction.';
  return `Log a transaction. Hold for ${nav.holdOption.label}.`;
});

const menuActive = computed(() => open.value || MENU_CHILD_ROUTES.has(String(route.name)));

function isCurrent(routeName: string): boolean {
  return String(route.name) === routeName;
}

function tabActive(routeName: 'budget' | 'savings' | 'stats'): boolean {
  return !open.value && String(route.name) === routeName;
}

function go(name: string): void {
  open.value = false;
  void router.push({ name });
}

function close(): void {
  open.value = false;
}

function toggleMenu(): void {
  open.value = !open.value;
}

function triggerHoldAction(): void {
  const option = nav.holdOption;
  if (option.id === 'none') return;
  navigator.vibrate?.(12);
  if (option.id === 'hub') {
    open.value = !open.value;
    return;
  }
  if (option.routeName !== null) {
    open.value = false;
    if (String(route.name) === option.routeName) return;
    void router.push({ name: option.routeName });
  }
}

function onPointerDown(e: PointerEvent): void {
  if (!visible.value) return;
  window.clearTimeout(holdTimer);
  holdTimer = undefined;
  pressing.value = true;
  heldThisPress = false;
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  if (!holdEnabled.value) return;
  holdTimer = window.setTimeout(() => {
    holdTimer = undefined;
    if (!visible.value || !pressing.value) return;
    heldThisPress = true;
    pressing.value = false;
    triggerHoldAction();
  }, HOLD_MS);
}

function onPointerUp(): void {
  window.clearTimeout(holdTimer);
  holdTimer = undefined;
  if (heldThisPress) {
    heldThisPress = false;
    pressing.value = false;
    return;
  }
  if (!pressing.value) return;
  pressing.value = false;
  if (open.value) close();
  else void router.push('/log');
}

function onPointerCancel(): void {
  window.clearTimeout(holdTimer);
  holdTimer = undefined;
  pressing.value = false;
  heldThisPress = false;
}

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
    heldThisPress = false;
    close();
  }
});

onMounted(() => {
  nav.hydrate();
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

          <section class="hub-group">
            <h2 class="hub-group-title">Modules</h2>
            <div class="hub-grid">
              <button
                v-for="item in MAIN_MODULES"
                :key="item.routeName"
                type="button"
                class="hub-tile"
                :class="{ current: isCurrent(item.routeName) }"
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

          <section class="hub-group">
            <h2 class="hub-group-title">Manage Money</h2>
            <div class="hub-grid">
              <button
                v-for="item in MONEY_SHORTCUTS"
                :key="item.routeName"
                type="button"
                class="hub-tile"
                :class="{ current: isCurrent(item.routeName) }"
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

          <section class="hub-group">
            <h2 class="hub-group-title">Tools &amp; Security</h2>
            <div class="hub-grid">
              <button
                v-for="item in TOOL_SHORTCUTS"
                :key="item.routeName"
                type="button"
                class="hub-tile"
                :class="{ current: isCurrent(item.routeName) }"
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

    <div class="dock-wrap" data-tour-id="hub" :class="{ open }">
      <nav class="dock" aria-label="Primary navigation">
        <button
          type="button"
          class="dock-tab"
          :class="{ active: tabActive('budget') }"
          data-dock-route="budget"
          :aria-current="tabActive('budget') ? 'page' : undefined"
          @click="go('budget')"
        >
          <CategoryIcon name="pie" :size="19" :stroke-width="tabActive('budget') ? 2.2 : 1.75" />
          <span>Budget</span>
        </button>

        <button
          type="button"
          class="dock-tab"
          :class="{ active: tabActive('savings') }"
          data-dock-route="savings"
          :aria-current="tabActive('savings') ? 'page' : undefined"
          @click="go('savings')"
        >
          <CategoryIcon name="piggy" :size="19" :stroke-width="tabActive('savings') ? 2.2 : 1.75" />
          <span>Savings</span>
        </button>

        <div class="dock-center" :class="{ pressing: pressing && !open && holdEnabled }">
          <svg v-if="holdEnabled" class="hub-ring" viewBox="0 0 56 56" aria-hidden="true">
            <circle
              class="hub-ring-fill"
              cx="28"
              cy="28"
              r="26"
              pathLength="100"
              transform="rotate(-90 28 28)"
            />
          </svg>
          <button
            type="button"
            class="hub"
            :class="[nav.plusStyle, { open, pressing: pressing && !open && holdEnabled }]"
            :aria-label="plusAriaLabel"
            @pointerdown="onPointerDown"
            @pointerup="onPointerUp"
            @pointercancel="onPointerCancel"
            @click="onClick"
            @contextmenu.prevent
          >
            <CategoryIcon name="plus" :size="22" :stroke-width="2.6" class="hub-plus" />
          </button>
        </div>

        <button
          type="button"
          class="dock-tab"
          :class="{ active: tabActive('stats') }"
          data-dock-route="stats"
          :aria-current="tabActive('stats') ? 'page' : undefined"
          @click="go('stats')"
        >
          <CategoryIcon name="chart" :size="19" :stroke-width="tabActive('stats') ? 2.2 : 1.75" />
          <span>Stats</span>
        </button>

        <button
          type="button"
          class="dock-tab"
          :class="{ active: menuActive }"
          data-dock-menu
          :aria-expanded="open"
          @click="toggleMenu"
        >
          <CategoryIcon name="grid" :size="19" :stroke-width="menuActive ? 2.2 : 1.75" />
          <span>Menu</span>
        </button>
      </nav>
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
  padding: calc(14px + var(--safe-top)) 16px calc(112px + var(--safe-bottom));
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

.hub-tile.current .hub-circle {
  background: #FFC93E;
  color: #131D33;
}

.hub-tile-label {
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.2;
  color: #D6DFEE;
}

.hub-tile.current .hub-tile-label {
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

/* Bottom capsule dock */
.dock-wrap {
  position: fixed;
  bottom: calc(16px + var(--safe-bottom));
  left: 0;
  right: 0;
  margin-inline: auto;
  width: min(396px, calc(100% - 28px));
  z-index: 50;
  pointer-events: none;
}

.dock {
  pointer-events: auto;
  width: 100%;
  height: 64px;
  padding: 7px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.96);
  border: 1px solid rgba(30, 58, 110, 0.12);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.85),
    0 12px 28px rgba(20, 30, 53, 0.14);
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 58px minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: 2px;
  box-sizing: border-box;
}

:root[data-theme='dark'] .dock {
  background: rgba(20, 30, 51, 0.96);
  border-color: rgba(255, 255, 255, 0.09);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.06),
    0 14px 32px rgba(0, 0, 0, 0.52);
}

.dock-tab {
  min-width: 0;
  height: 48px;
  margin: 0;
  padding: 4px 2px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--color-textDim);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0.01em;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  box-sizing: border-box;
  transition:
    color var(--dur-press) var(--ease-standard),
    background-color var(--dur-press) var(--ease-standard),
    transform var(--dur-press) var(--ease-standard);
}

.dock-tab :deep(svg) {
  display: block;
  flex: none;
}

.dock-tab:active {
  transform: scale(0.94);
}

.dock-tab.active {
  background: rgba(30, 58, 110, 0.09);
  color: var(--color-primary);
  font-weight: 700;
}

:root[data-theme='dark'] .dock-tab.active {
  background: rgba(127, 163, 224, 0.14);
  color: var(--color-primary);
}

.dock-center {
  position: relative;
  width: 58px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}

.hub {
  position: relative;
  z-index: 1;
  width: 48px;
  height: 48px;
  min-width: 48px;
  min-height: 48px;
  margin: 0;
  padding: 0;
  line-height: 0;
  border-radius: 50%;
  border: 1.5px solid transparent;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
  transform-origin: center;
  transition:
    transform var(--dur-press) var(--ease-standard),
    background-color 160ms ease,
    border-color 160ms ease,
    box-shadow 160ms ease;
}

.hub.gold {
  background: var(--color-accent);
  color: var(--color-onAccent);
  border-color: transparent;
  box-shadow: 0 4px 12px rgba(246, 181, 30, 0.28);
}

.hub.navy {
  background: #243350;
  color: #FFC93E;
  border-color: rgba(255, 201, 62, 0.42);
  box-shadow: 0 4px 12px rgba(10, 15, 26, 0.28);
}

.hub.open {
  background: #243350;
  color: #F8FAFC;
  border-color: rgba(255, 201, 62, 0.45);
}

.hub:active,
.hub.pressing {
  transform: scale(0.93);
}

.hub-ring {
  position: absolute;
  top: -4px;
  left: 1px;
  width: 56px;
  height: 56px;
  pointer-events: none;
  z-index: 2;
}

.hub-ring-fill {
  fill: none;
  stroke: var(--color-accent);
  stroke-width: 2.75;
  stroke-linecap: round;
  stroke-dasharray: 100;
  stroke-dashoffset: 100;
  opacity: 0;
  transition: none;
}

.dock-center.pressing .hub-ring-fill {
  opacity: 1;
  stroke-dashoffset: 0;
  transition: stroke-dashoffset 350ms linear;
}

.hub-plus {
  display: block;
  flex: none;
  transform-origin: center;
  transition: transform 200ms var(--ease-out-expo);
}

.hub.open .hub-plus {
  transform: rotate(45deg);
}

@media (prefers-reduced-motion: reduce) {
  .dock-tab:active,
  .hub.pressing,
  .hub:active,
  .hub-tile:active .hub-circle,
  .hub-dismiss:active,
  .hub-overlay-enter-from .hub-sheet,
  .hub-overlay-leave-to .hub-sheet,
  .hub-overlay-enter-from .hub-group {
    transform: none !important;
  }

  .hub-overlay-enter-active .hub-group {
    transition-delay: 0ms !important;
  }

  .hub-overlay-leave-active .hub-group {
    transition: none !important;
  }

  .dock-tab,
  .hub,
  .hub-ring-fill,
  .hub-plus,
  .hub-circle,
  .hub-dismiss {
    transition-property: opacity, background-color, color, border-color !important;
    transition-duration: 120ms !important;
  }
}
</style>
