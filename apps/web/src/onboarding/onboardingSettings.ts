import { readStorageItem, removeStorageItem, writeStorageItem } from '../utils/storage';

const ONBOARDING_KEY = 'mapera.onboarding.v1';
const TOUR_KEY = 'mapera.tour.v1';

export type OnboardingStatus = 'done' | 'skipped';
export type TourStatus = 'done' | 'skipped';

export function readOnboardingStatus(): OnboardingStatus | null {
  const raw = readStorageItem(ONBOARDING_KEY);
  return raw === 'done' || raw === 'skipped' ? raw : null;
}

export function writeOnboardingStatus(status: OnboardingStatus): void {
  writeStorageItem(ONBOARDING_KEY, status);
}

export function clearOnboardingStatus(): void {
  removeStorageItem(ONBOARDING_KEY);
}

export function readTourStatus(): TourStatus | null {
  const raw = readStorageItem(TOUR_KEY);
  return raw === 'done' || raw === 'skipped' ? raw : null;
}

export function writeTourStatus(status: TourStatus): void {
  writeStorageItem(TOUR_KEY, status);
}

export function clearTourStatus(): void {
  removeStorageItem(TOUR_KEY);
}

export function isDemoSeed(): boolean {
  try {
    return (
      import.meta.env.DEV &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('seed') === 'demo'
    );
  } catch {
    return false;
  }
}
