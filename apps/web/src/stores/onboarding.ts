import { defineStore } from 'pinia';
import { onScopeDispose, ref } from 'vue';
import type { Account, BalanceAdjustment, Budget, Transaction } from '../db/repositories/types';
import { isFreshLedger } from '../domain/onboarding';
import {
  clearOnboardingStatus,
  clearTourStatus,
  readOnboardingStatus,
  readTourStatus,
  writeOnboardingStatus,
  writeTourStatus,
  type OnboardingStatus,
  type TourStatus,
} from '../onboarding/onboardingSettings';

const TOUR_STOP_MAX = 6;
const TOAST_DURATION_MS = 3200;

export const useOnboardingStore = defineStore('onboarding', () => {
  const status = ref<OnboardingStatus | 'pending'>('pending');
  const tourStatus = ref<TourStatus | 'pending'>('pending');
  const hydrated = ref(false);
  const tourActive = ref(false);
  const tourStop = ref(0);
  const toastMessage = ref<string | null>(null);

  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  function clearToastTimer(): void {
    if (toastTimer !== null) {
      globalThis.clearTimeout(toastTimer);
      toastTimer = null;
    }
  }

  onScopeDispose(clearToastTimer);

  function showToast(message: string): void {
    clearToastTimer();
    toastMessage.value = message;
    toastTimer = globalThis.setTimeout(() => {
      toastMessage.value = null;
      toastTimer = null;
    }, TOAST_DURATION_MS);
  }

  function dismissToast(): void {
    clearToastTimer();
    toastMessage.value = null;
  }

  function hydrate(): void {
    if (hydrated.value) return;
    status.value = readOnboardingStatus() ?? 'pending';
    tourStatus.value = readTourStatus() ?? 'pending';
    hydrated.value = true;
  }

  function complete(): void {
    status.value = 'done';
    writeOnboardingStatus('done');
  }

  function skip(): void {
    status.value = 'skipped';
    writeOnboardingStatus('skipped');
  }

  function markRestoreDone(): void {
    status.value = 'done';
    tourStatus.value = 'done';
    writeOnboardingStatus('done');
    writeTourStatus('done');
  }

  function evaluateFreshInstall(
    accounts: Account[],
    transactions: Transaction[],
    allBudgets: Budget[],
    isDemo: boolean,
    balanceAdjustments: BalanceAdjustment[] = [],
  ): boolean {
    if (!hydrated.value) hydrate();
    if (status.value !== 'pending') return false;
    if (isDemo || !isFreshLedger(accounts, transactions, allBudgets, balanceAdjustments)) {
      complete();
      tourStatus.value = 'done';
      writeTourStatus('done');
      return false;
    }
    return true;
  }

  function startTour(): void {
    dismissToast();
    tourStop.value = 0;
    tourActive.value = true;
  }

  function finishTour(): void {
    tourActive.value = false;
    tourStatus.value = 'done';
    writeTourStatus('done');
    showToast('Tour finished · Replay in More → App guide');
  }

  function nextTourStop(): void {
    if (tourStop.value < TOUR_STOP_MAX) {
      tourStop.value += 1;
    } else {
      finishTour();
    }
  }

  function prevTourStop(): void {
    if (tourStop.value > 0) {
      tourStop.value -= 1;
    }
  }

  function skipTour(shouldShowToast = true): void {
    tourActive.value = false;
    tourStatus.value = 'skipped';
    writeTourStatus('skipped');
    if (shouldShowToast) {
      showToast('Guide skipped · Replay in More → App guide');
    }
  }

  function reset(): void {
    clearToastTimer();
    clearOnboardingStatus();
    clearTourStatus();
    status.value = 'pending';
    tourStatus.value = 'pending';
    hydrated.value = false;
    tourActive.value = false;
    tourStop.value = 0;
    toastMessage.value = null;
  }

  return {
    status,
    tourStatus,
    hydrated,
    tourActive,
    tourStop,
    toastMessage,
    hydrate,
    evaluateFreshInstall,
    complete,
    skip,
    markRestoreDone,
    startTour,
    nextTourStop,
    prevTourStop,
    skipTour,
    finishTour,
    dismissToast,
    reset,
  };
});
