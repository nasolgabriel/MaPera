const ONBOARDING_KEY = 'mapera.onboarding.v1';
const TOUR_KEY = 'mapera.tour.v1';

export type OnboardingStatus = 'done' | 'skipped';
export type TourStatus = 'done' | 'skipped';

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readOnboardingStatus(): OnboardingStatus | null {
  try {
    const raw = storage()?.getItem(ONBOARDING_KEY);
    return raw === 'done' || raw === 'skipped' ? raw : null;
  } catch {
    return null;
  }
}

export function writeOnboardingStatus(status: OnboardingStatus): void {
  try {
    storage()?.setItem(ONBOARDING_KEY, status);
  } catch {
    return;
  }
}

export function clearOnboardingStatus(): void {
  try {
    storage()?.removeItem(ONBOARDING_KEY);
  } catch {
    return;
  }
}

export function readTourStatus(): TourStatus | null {
  try {
    const raw = storage()?.getItem(TOUR_KEY);
    return raw === 'done' || raw === 'skipped' ? raw : null;
  } catch {
    return null;
  }
}

export function writeTourStatus(status: TourStatus): void {
  try {
    storage()?.setItem(TOUR_KEY, status);
  } catch {
    return;
  }
}

export function clearTourStatus(): void {
  try {
    storage()?.removeItem(TOUR_KEY);
  } catch {
    return;
  }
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
