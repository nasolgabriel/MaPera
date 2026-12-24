export const PIN_LENGTH = 4;

export const FREE_ATTEMPTS = 4;

export const BACKGROUND_GRACE_MS = 30_000;

const COOLDOWN_LADDER_MS = [30_000, 60_000, 300_000, 900_000, 3_600_000] as const;

const PIN_RE = new RegExp(`^\\d{${PIN_LENGTH}}$`);

export function isValidPin(pin: string): boolean {
  return PIN_RE.test(pin);
}

export function cooldownMs(failedAttempts: number): number {
  const over = failedAttempts - FREE_ATTEMPTS;
  if (over <= 0) return 0;
  return COOLDOWN_LADDER_MS[Math.min(over, COOLDOWN_LADDER_MS.length) - 1] ?? 0;
}

export function cooldownUntil(failedAttempts: number, now: number): number | null {
  const ms = cooldownMs(failedAttempts);
  return ms === 0 ? null : now + ms;
}

export function remainingCooldownMs(until: number | null, now: number): number {
  if (until === null) return 0;
  return Math.max(0, until - now);
}

export function isThrottled(until: number | null, now: number): boolean {
  return remainingCooldownMs(until, now) > 0;
}

export function shouldRelock(
  hiddenAt: number | null,
  now: number,
  graceMs: number = BACKGROUND_GRACE_MS,
): boolean {
  if (hiddenAt === null) return false;
  return now - hiddenAt >= graceMs;
}

export function formatCooldown(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
