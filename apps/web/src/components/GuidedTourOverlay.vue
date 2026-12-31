<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { registerDismiss } from '../composables/useSheetGuard';
import { useNavStore } from '../stores/nav';
import { useOnboardingStore } from '../stores/onboarding';

interface TourStop {
  id: string;
  route: string;
  radius: number;
  pad: number;
  title: string;
  body: string;
}

const TOUR_STOPS: readonly TourStop[] = [
  {
    id: 'month',
    route: '/',
    radius: 999,
    pad: 5,
    title: 'Month & calendar',
    body: 'Tap the month chip to open a heat-map calendar showing daily spend and upcoming due dates.',
  },
  {
    id: 'donut',
    route: '/',
    radius: 16,
    pad: 4,
    title: 'Budget donut & safe spend',
    body: 'Shows what is left of your monthly caps and daily safe spend. Tap any slice to filter recents.',
  },
  {
    id: 'wallets',
    route: '/',
    radius: 14,
    pad: 4,
    title: 'Your wallets',
    body: 'Live balances per wallet with color badges. Swipe sideways when you have more than 4.',
  },
  {
    id: 'hub',
    route: '/',
    radius: 999,
    pad: 6,
    title: 'Navigation dock & + button',
    body: 'Switch tabs or open Menu in 1 tap. Tap + to log, or hold (350ms) for your shortcut.',
  },
  {
    id: 'savings-hero',
    route: '/savings',
    radius: 18,
    pad: 4,
    title: 'Savings & weekly streaks',
    body: 'See your total saved, weekly streaks, goal milestones, and balance adjustments.',
  },
  {
    id: 'stats-bars',
    route: '/stats',
    radius: 16,
    pad: 4,
    title: 'Statistics & trends',
    body: 'Switch between Savings, Budget, and Net to compare months.',
  },
  {
    id: 'more-replay',
    route: '/more',
    radius: 14,
    pad: 4,
    title: 'Tools, lock & replay guide',
    body: 'Adjust theme, + button shortcut, PIN lock, and backups here. Tap App guide to replay this tour.',
  },
];

const MAX_POLL_FRAMES = 90;

const nav = useNavStore();
const onboarding = useOnboardingStore();
const route = useRoute();
const router = useRouter();

const coachRef = ref<HTMLElement | null>(null);
const targetReady = ref(false);
const spotBox = ref({
  top: 24,
  left: 16,
  width: 0,
  height: 0,
  radius: 14,
});
const coachTop = ref(120);

let pollRafId: number | null = null;
let settleRafId: number | null = null;
let syncRunId = 0;
let navigatingCount = 0;
let unmounted = false;
let unregisterDismiss: (() => void) | null = null;

const currentStop = computed<TourStop>(() => {
  const base = TOUR_STOPS[onboarding.tourStop] ?? TOUR_STOPS[0]!;
  if (base.id !== 'hub') return base;
  const body =
    nav.plusHoldAction === 'none'
      ? 'Switch tabs or open Menu in 1 tap. Tap + to log an entry.'
      : `Switch tabs or open Menu in 1 tap. Tap + to log, or hold (350ms) for ${nav.holdOption.label}.`;
  return { ...base, body };
});

const isLastStop = computed(() => onboarding.tourStop >= TOUR_STOPS.length - 1);

const spotStyle = computed(() => ({
  top: `${spotBox.value.top}px`,
  left: `${spotBox.value.left}px`,
  width: `${spotBox.value.width}px`,
  height: `${spotBox.value.height}px`,
  borderRadius: `${spotBox.value.radius}px`,
  opacity: targetReady.value ? '1' : '0',
}));

function cancelScheduledFrames(): void {
  if (pollRafId !== null) {
    window.cancelAnimationFrame(pollRafId);
    pollRafId = null;
  }
  if (settleRafId !== null) {
    window.cancelAnimationFrame(settleRafId);
    settleRafId = null;
  }
}

function findTarget(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tour-id="${id}"]`);
}

function measureElement(target: HTMLElement, stop: TourStop): void {
  const rect = target.getBoundingClientRect();
  const pad = stop.pad;
  const top = rect.top - pad;
  const left = rect.left - pad;
  const width = rect.width + pad * 2;
  const height = rect.height + pad * 2;

  spotBox.value = {
    top,
    left,
    width,
    height,
    radius: stop.radius,
  };
  targetReady.value = true;

  const viewportHeight = window.innerHeight || 844;
  const coachHeight = coachRef.value?.offsetHeight || 168;
  const targetCenterY = top + height / 2;
  const placeAbove = targetCenterY > viewportHeight * 0.56;
  const desiredTop = placeAbove
    ? Math.max(16, top - coachHeight - 14)
    : Math.min(viewportHeight - coachHeight - 20, top + height + 14);
  coachTop.value = Math.max(16, desiredTop);
}

function getCoachFocusables(): HTMLElement[] {
  if (!coachRef.value) return [];
  return Array.from(
    coachRef.value.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  );
}

function focusCoach(force = false): void {
  if (unmounted || !onboarding.tourActive || !coachRef.value) return;
  const activeEl = document.activeElement;
  if (!force && activeEl instanceof Node && coachRef.value.contains(activeEl)) return;
  const focusables = getCoachFocusables();
  const target = focusables[0] ?? coachRef.value;
  target.focus?.({ preventScroll: true });
}

function onCoachTab(e: KeyboardEvent): void {
  if (!coachRef.value) return;
  const focusables = getCoachFocusables();
  if (focusables.length === 0) {
    coachRef.value.focus?.({ preventScroll: true });
    return;
  }
  const currentIndex =
    document.activeElement instanceof HTMLElement
      ? focusables.indexOf(document.activeElement)
      : -1;
  const delta = e.shiftKey ? -1 : 1;
  const nextIndex =
    currentIndex === -1
      ? e.shiftKey
        ? focusables.length - 1
        : 0
      : (currentIndex + delta + focusables.length) % focusables.length;
  focusables[nextIndex]?.focus?.({ preventScroll: true });
}

function scheduleSettleMeasurement(stop: TourStop, runId: number): void {
  if (unmounted || runId !== syncRunId || !onboarding.tourActive) return;
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
  settleRafId = window.requestAnimationFrame(() => {
    settleRafId = null;
    if (unmounted || runId !== syncRunId || !onboarding.tourActive) return;
    const el = findTarget(stop.id);
    if (el) measureElement(el, stop);
  });
}

async function syncStopPosition(forceFocus = false): Promise<void> {
  cancelScheduledFrames();
  const runId = ++syncRunId;

  if (unmounted || !onboarding.tourActive) {
    targetReady.value = false;
    return;
  }

  const stop = currentStop.value;
  targetReady.value = false;

  if (route.path !== stop.route) {
    navigatingCount += 1;
    try {
      await router.push(stop.route);
    } finally {
      navigatingCount = Math.max(0, navigatingCount - 1);
    }
  }
  if (unmounted || runId !== syncRunId || !onboarding.tourActive) return;

  await nextTick();
  if (unmounted || runId !== syncRunId || !onboarding.tourActive) return;

  focusCoach(forceFocus);

  const immediateTarget = findTarget(stop.id);
  if (immediateTarget) {
    immediateTarget.scrollIntoView?.({ block: 'nearest' });
    measureElement(immediateTarget, stop);
    await nextTick();
    if (unmounted || runId !== syncRunId || !onboarding.tourActive) return;
    measureElement(immediateTarget, stop);
    scheduleSettleMeasurement(stop, runId);
    return;
  }

  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;

  let frames = 0;
  const poll = (): void => {
    pollRafId = null;
    if (unmounted || runId !== syncRunId || !onboarding.tourActive) return;
    const target = findTarget(stop.id);
    if (target) {
      target.scrollIntoView?.({ block: 'nearest' });
      measureElement(target, stop);
      scheduleSettleMeasurement(stop, runId);
      return;
    }
    frames += 1;
    if (!unmounted && runId === syncRunId && onboarding.tourActive && frames < MAX_POLL_FRAMES) {
      pollRafId = window.requestAnimationFrame(poll);
    }
  };
  pollRafId = window.requestAnimationFrame(poll);
}

function returnHomeIfNeeded(): void {
  if (!unmounted && route.path !== '/') {
    void router.replace('/');
  }
}

function handleSkip(): void {
  onboarding.skipTour();
  returnHomeIfNeeded();
}

function handleNext(): void {
  if (isLastStop.value) {
    onboarding.finishTour();
    returnHomeIfNeeded();
  } else {
    onboarding.nextTourStop();
  }
}

function handlePrev(): void {
  onboarding.prevTourStop();
}

function onViewportChange(): void {
  if (unmounted || !onboarding.tourActive) return;
  const stop = currentStop.value;
  const target = findTarget(stop.id);
  if (target) measureElement(target, stop);
}

let viewportBound = false;

function bindViewportListeners(): void {
  if (viewportBound) return;
  viewportBound = true;
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('scroll', onViewportChange, { passive: true });
}

function unbindViewportListeners(): void {
  if (!viewportBound) return;
  viewportBound = false;
  window.removeEventListener('resize', onViewportChange);
  window.removeEventListener('scroll', onViewportChange);
}

watch(
  () => onboarding.tourActive,
  (active, wasActive) => {
    if (unmounted) return;
    unregisterDismiss?.();
    unregisterDismiss = active ? registerDismiss(handleSkip) : null;
    if (active) {
      bindViewportListeners();
      void syncStopPosition(true);
    } else {
      unbindViewportListeners();
      cancelScheduledFrames();
      targetReady.value = false;
      if (wasActive) returnHomeIfNeeded();
    }
  },
  { immediate: true },
);

watch(
  () => onboarding.tourStop,
  () => {
    if (!unmounted && onboarding.tourActive) {
      void syncStopPosition(false);
    }
  },
);

watch(
  () => route.path,
  (newPath) => {
    if (unmounted) return;
    if (onboarding.tourActive && navigatingCount === 0 && newPath !== currentStop.value.route) {
      onboarding.skipTour();
    }
  },
  { flush: 'sync' },
);

onBeforeUnmount(() => {
  unmounted = true;
  syncRunId += 1;
  cancelScheduledFrames();
  unregisterDismiss?.();
  unregisterDismiss = null;
  unbindViewportListeners();
});
</script>

<template>
  <div>
    <div
      v-if="onboarding.tourActive"
      class="tour-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="MaPera guided tour"
      @click.self="handleSkip"
      @keydown.tab.prevent="onCoachTab"
    >
      <div class="tour-spot-box" :style="spotStyle" aria-hidden="true"></div>

      <div
        ref="coachRef"
        tabindex="-1"
        class="tour-coach"
        :style="{ top: `${coachTop}px` }"
        @click.stop
      >
        <div class="coach-top">
          <span class="coach-kicker mono">
            Guide {{ onboarding.tourStop + 1 }} of {{ TOUR_STOPS.length }} · {{ currentStop.route }}
          </span>
          <button type="button" class="coach-skip" @click="handleSkip">Skip tour</button>
        </div>

        <div class="coach-copy">
          <h2 class="coach-title">{{ currentStop.title }}</h2>
          <p class="coach-body">{{ currentStop.body }}</p>
        </div>

        <div class="coach-foot">
          <div class="coach-dots" aria-hidden="true">
            <span
              v-for="(stop, idx) in TOUR_STOPS"
              :key="stop.id"
              class="coach-dot"
              :class="{ active: idx === onboarding.tourStop }"
            ></span>
          </div>
          <div class="coach-actions">
            <button
              v-if="onboarding.tourStop > 0"
              type="button"
              class="coach-back"
              @click="handlePrev"
            >
              Back
            </button>
            <button type="button" class="coach-next" @click="handleNext">
              {{ isLastStop ? 'Done' : 'Next' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="onboarding.toastMessage"
      class="tour-toast"
      role="status"
      aria-live="polite"
      @click="onboarding.dismissToast()"
    >
      {{ onboarding.toastMessage }}
    </div>
  </div>
</template>

<style scoped>
.tour-overlay {
  position: fixed;
  inset: 0;
  z-index: 70;
  background: transparent;
}

.tour-spot-box {
  position: fixed;
  border: 2.5px solid var(--color-accent);
  box-shadow: 0 0 0 9999px rgba(10, 15, 28, 0.72);
  pointer-events: none;
  transition:
    top 360ms cubic-bezier(0.2, 0.8, 0.2, 1),
    left 360ms cubic-bezier(0.2, 0.8, 0.2, 1),
    width 360ms cubic-bezier(0.2, 0.8, 0.2, 1),
    height 360ms cubic-bezier(0.2, 0.8, 0.2, 1),
    border-radius 320ms cubic-bezier(0.2, 0.8, 0.2, 1),
    opacity 180ms ease;
}

.tour-coach {
  position: fixed;
  left: 16px;
  right: 16px;
  max-width: 448px;
  margin: 0 auto;
  z-index: 71;
  padding: 16px;
  background: var(--tooltip-bg);
  color: #FCFCFD;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 16px;
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.42);
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition:
    top 360ms cubic-bezier(0.2, 0.8, 0.2, 1),
    opacity 220ms ease;
}

.coach-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.coach-kicker {
  font-size: var(--text-xs);
  font-weight: 700;
  color: #FFC93E;
}

.coach-skip {
  min-height: 36px;
  min-width: 44px;
  padding: 0 6px;
  font-size: var(--text-xs);
  font-weight: 600;
  color: rgba(252, 252, 253, 0.82);
  text-decoration: underline;
}

.coach-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.coach-title {
  margin: 0;
  font-size: var(--text-base);
  font-weight: 700;
  color: #FCFCFD;
}

.coach-body {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.5;
  color: rgba(252, 252, 253, 0.85);
}

.coach-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 4px;
}

.coach-dots {
  display: flex;
  align-items: center;
  gap: 5px;
}

.coach-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.3);
  transition: width 200ms ease, background-color 200ms ease;
}

.coach-dot.active {
  width: 16px;
  background: #FFC93E;
}

.coach-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.coach-back {
  min-height: 40px;
  padding: 0 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.12);
  color: #FCFCFD;
  font-size: var(--text-xs);
  font-weight: 600;
}

.coach-next {
  min-height: 40px;
  padding: 0 16px;
  border-radius: 10px;
  background: var(--color-accent);
  color: var(--color-onAccent);
  font-size: var(--text-xs);
  font-weight: 800;
}

.tour-toast {
  position: fixed;
  left: 16px;
  right: 16px;
  bottom: calc(96px + var(--safe-bottom));
  max-width: 448px;
  margin: 0 auto;
  z-index: 42;
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--tooltip-bg);
  color: #FCFCFD;
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.28);
  font-size: var(--text-xs);
  font-weight: 600;
  text-align: center;
  cursor: pointer;
}

@media (prefers-reduced-motion: reduce) {
  .tour-spot-box,
  .tour-coach,
  .coach-dot {
    transition-duration: 0.01ms !important;
  }
}
</style>
