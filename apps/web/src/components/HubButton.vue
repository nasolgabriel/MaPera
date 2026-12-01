<script setup lang="ts">
// Tap opens /log; 350ms hold opens the grouped navigation hub.
// Renders as a 62px navy circle with a saffron rim when closed and a ✕ button when open.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useLedgerStore } from '../stores/ledger';
import { sheetOpen } from '../composables/useSheetGuard';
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

const visible = computed(
  () =>
    !sheetOpen.value &&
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
let bloomedThisPress = false;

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
  pressing.value = true;
  bloomedThisPress = false;
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  holdTimer = window.setTimeout(() => {
    open.value = !open.value;
    bloomedThisPress = true;
  }, HOLD_MS);
}

function onPointerMove(e: PointerEvent): void {
  if (!pressing.value || !open.value) return;
  highlighted.value = destinationAt(e.clientX, e.clientY);
}

function onPointerUp(e: PointerEvent): void {
  window.clearTimeout(holdTimer);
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
  pressing.value = false;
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

watch(visible, (v) => {
  if (!v) close();
});

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
  if (!store.loaded) void store.load();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  window.clearTimeout(holdTimer);
});
</script>

<template>
  <div v-if="visible">
    <Transition name="hub-fade">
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

    <div class="hub-wrap" :class="{ open }">
      <button
        class="hub"
        :class="{ open }"
        :aria-label="open ? 'Close navigation hub' : 'Log a transaction. Hold for module navigation.'"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
        @click="onClick"
        @contextmenu.prevent
      >
        <svg
          v-if="open"
          class="hub-close-icon"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
        <span v-else class="hub-closed-inner">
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
  animation: hub-sheet-in 220ms var(--ease-standard);
}

@keyframes hub-sheet-in {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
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

.hub-fade-enter-active,
.hub-fade-leave-active {
  transition: opacity 180ms ease;
}
.hub-fade-enter-from,
.hub-fade-leave-to {
  opacity: 0;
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

.hub-closed-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  line-height: 1;
}

.hub-plus {
  color: #FFC93E;
}

.hub-sub {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: rgba(255, 255, 255, 0.86);
}

.hub-close-icon {
  color: #F8FAFC;
}

@media (prefers-reduced-motion: reduce) {
  .hub,
  .hub-circle,
  .hub-sheet,
  .hub-fade-enter-active,
  .hub-fade-leave-active {
    transition: none;
    animation: none;
  }
}
</style>
