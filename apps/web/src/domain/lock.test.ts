import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_GRACE_MS,
  FREE_ATTEMPTS,
  PIN_LENGTH,
  cooldownMs,
  cooldownUntil,
  formatCooldown,
  isThrottled,
  isValidPin,
  remainingCooldownMs,
  shouldRelock,
} from './lock';

describe('isValidPin', () => {
  it('accepts exactly PIN_LENGTH digits', () => {
    expect(isValidPin('0000')).toBe(true);
    expect(isValidPin('9317')).toBe(true);
    expect('0000'.length).toBe(PIN_LENGTH);
  });

  it('rejects wrong length, non-digits and empty input', () => {
    expect(isValidPin('')).toBe(false);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('12345')).toBe(false);
    expect(isValidPin('12a4')).toBe(false);
    expect(isValidPin('12 4')).toBe(false);
    expect(isValidPin(' 1234')).toBe(false);
    expect(isValidPin('1234\n')).toBe(false);
  });
});

describe('cooldownMs', () => {
  it('lets the first four wrong tries through with no delay', () => {
    for (let attempts = 0; attempts <= FREE_ATTEMPTS; attempts += 1) {
      expect(cooldownMs(attempts)).toBe(0);
    }
  });

  it('escalates from the fifth wrong try', () => {
    expect(cooldownMs(5)).toBe(30_000);
    expect(cooldownMs(6)).toBe(60_000);
    expect(cooldownMs(7)).toBe(300_000);
    expect(cooldownMs(8)).toBe(900_000);
  });

  it('caps at one hour and never grows unbounded', () => {
    expect(cooldownMs(9)).toBe(3_600_000);
    expect(cooldownMs(50)).toBe(3_600_000);
    expect(cooldownMs(10_000)).toBe(3_600_000);
  });

  it('is monotonic in the number of failures', () => {
    for (let attempts = 1; attempts < 20; attempts += 1) {
      expect(cooldownMs(attempts)).toBeGreaterThanOrEqual(cooldownMs(attempts - 1));
    }
  });
});

describe('cooldownUntil', () => {
  it('returns null while the user is still under the free-attempt budget', () => {
    expect(cooldownUntil(3, 1_000)).toBeNull();
  });

  it('stamps the deadline onto the supplied clock', () => {
    expect(cooldownUntil(5, 1_000)).toBe(31_000);
  });
});

describe('remainingCooldownMs / isThrottled', () => {
  it('reports no cooldown when none is set', () => {
    expect(remainingCooldownMs(null, 5_000)).toBe(0);
    expect(isThrottled(null, 5_000)).toBe(false);
  });

  it('counts down and never goes negative', () => {
    expect(remainingCooldownMs(10_000, 4_000)).toBe(6_000);
    expect(remainingCooldownMs(10_000, 10_000)).toBe(0);
    expect(remainingCooldownMs(10_000, 99_000)).toBe(0);
  });

  it('is throttled only while time remains', () => {
    expect(isThrottled(10_000, 9_999)).toBe(true);
    expect(isThrottled(10_000, 10_000)).toBe(false);
  });
});

describe('shouldRelock', () => {
  it('never relocks when the app was not backgrounded', () => {
    expect(shouldRelock(null, 999_999)).toBe(false);
  });

  it('holds the session open inside the grace window', () => {
    expect(shouldRelock(1_000, 1_000 + BACKGROUND_GRACE_MS - 1)).toBe(false);
  });

  it('relocks once the grace window elapses', () => {
    expect(shouldRelock(1_000, 1_000 + BACKGROUND_GRACE_MS)).toBe(true);
    expect(shouldRelock(1_000, 1_000 + BACKGROUND_GRACE_MS * 10)).toBe(true);
  });

  it('honours a caller-supplied grace window', () => {
    expect(shouldRelock(0, 5_000, 10_000)).toBe(false);
    expect(shouldRelock(0, 5_000, 1_000)).toBe(true);
    expect(shouldRelock(0, 0, 0)).toBe(true);
  });
});

describe('formatCooldown', () => {
  it('renders m:ss and rounds partial seconds up', () => {
    expect(formatCooldown(30_000)).toBe('0:30');
    expect(formatCooldown(29_001)).toBe('0:30');
    expect(formatCooldown(60_000)).toBe('1:00');
    expect(formatCooldown(305_000)).toBe('5:05');
    expect(formatCooldown(3_600_000)).toBe('60:00');
    expect(formatCooldown(0)).toBe('0:00');
  });
});
