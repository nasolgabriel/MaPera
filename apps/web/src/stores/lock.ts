import { defineStore } from 'pinia';
import { computed, onScopeDispose, ref } from 'vue';
import { closeDb, encryptDatabase, getDbKey, hasDbKey, rekeyDatabase, setDbKey } from '../db';
import { encryptionSupported } from '../db/drivers/capacitorDriver';
import {
  biometryStatus,
  clearBiometricDbKey,
  hasBiometricDbKey,
  loadBiometricDbKey,
  promptBiometric,
  saveBiometricDbKey,
} from '../lock/biometric';
import {
  clearLockSettings,
  isDbEncrypted,
  readLockSettings,
  writeLockSettings,
  writeParkedDbKey,
  type LockSettings,
} from '../lock/lockSettings';
import { constantTimeEqual, deriveDbKey, deriveVerifier, randomSalt } from '../lock/pinCrypto';
import {
  cooldownUntil as nextCooldownUntil,
  formatCooldown,
  isThrottled,
  isValidPin,
  remainingCooldownMs,
  shouldRelock,
} from '../domain/lock';

export const useLockStore = defineStore('lock', () => {
  const settings = ref<LockSettings | null>(null);
  const locked = ref(false);
  const hydrated = ref(false);
  const busy = ref(false);
  const error = ref<string | null>(null);
  const biometricAvailable = ref(false);
  const biometricLabel = ref('Biometrics');
  const now = ref(Date.now());
  const liveKey = ref(false);
  const biometricKeyStored = ref(false);

  let hiddenAt: number | null = null;
  let ticker: number | undefined;

  const enabled = computed(() => settings.value !== null);
  const biometricEnabled = computed(() => settings.value?.biometric === true);
  const throttled = computed(() => isThrottled(settings.value?.cooldownUntil ?? null, now.value));
  const cooldownLeftMs = computed(() =>
    remainingCooldownMs(settings.value?.cooldownUntil ?? null, now.value),
  );
  const displayError = computed(() =>
    throttled.value
      ? `Too many attempts · try again in ${formatCooldown(cooldownLeftMs.value)}`
      : error.value,
  );
  const biometricOffered = computed(
    () =>
      locked.value &&
      biometricEnabled.value &&
      biometricAvailable.value &&
      !throttled.value &&
      (liveKey.value || biometricKeyStored.value),
  );

  function persist(next: LockSettings | null): void {
    settings.value = next;
    if (next === null) clearLockSettings();
    else writeLockSettings(next);
  }

  function startTicker(): void {
    if (ticker !== undefined || !throttled.value) return;
    ticker = window.setInterval(() => {
      now.value = Date.now();
      if (!throttled.value) stopTicker();
    }, 500);
  }

  function stopTicker(): void {
    if (ticker === undefined) return;
    window.clearInterval(ticker);
    ticker = undefined;
  }

  onScopeDispose(stopTicker);

  async function refreshBiometry(): Promise<void> {
    const status = await biometryStatus();
    biometricAvailable.value = status.available;
    biometricLabel.value = status.label;
  }

  function hydrate(): void {
    if (hydrated.value) return;
    const stored = readLockSettings();
    settings.value = stored;
    locked.value = stored !== null;
    liveKey.value = false;
    biometricKeyStored.value = stored?.biometric === true && hasBiometricDbKey();
    hydrated.value = true;
    if (locked.value) startTicker();
    void refreshBiometry();
  }

  function registerFailure(): void {
    const current = settings.value;
    if (current === null) return;
    const failedAttempts = current.failedAttempts + 1;
    const ts = Date.now();
    now.value = ts;
    const until = nextCooldownUntil(failedAttempts, ts);
    persist({
      ...current,
      failedAttempts,
      cooldownUntil: until,
    });
    if (until !== null) startTicker();
  }

  function clearFailures(): void {
    const current = settings.value;
    if (current === null) return;
    persist({ ...current, failedAttempts: 0, cooldownUntil: null });
  }

  async function verify(pin: string): Promise<boolean> {
    const current = settings.value;
    if (current === null) return false;
    const candidate = await deriveVerifier(pin, current.salt);
    return constantTimeEqual(candidate, current.verifier);
  }

  async function unlockWithPin(pin: string): Promise<boolean> {
    const current = settings.value;
    if (current === null) return true;
    now.value = Date.now();
    if (throttled.value) return false;
    if (!isValidPin(pin)) {
      error.value = 'Enter your 4-digit PIN';
      return false;
    }
    busy.value = true;
    error.value = null;
    try {
      if (!(await verify(pin))) {
        registerFailure();
        error.value = 'Wrong PIN';
        return false;
      }
      const key = await deriveDbKey(pin, current.salt);
      setDbKey(key);
      liveKey.value = true;
      if (current.biometric && !biometricKeyStored.value) {
        biometricKeyStored.value = saveBiometricDbKey(key);
      }
      clearFailures();
      locked.value = false;
      hiddenAt = null;
      stopTicker();
      return true;
    } finally {
      busy.value = false;
    }
  }

  async function unlockWithBiometric(): Promise<boolean> {
    if (!biometricOffered.value) return false;
    busy.value = true;
    error.value = null;
    try {
      if (!(await promptBiometric())) return false;
      if (!hasDbKey()) {
        const storedKey = loadBiometricDbKey();
        if (storedKey === null) {
          biometricKeyStored.value = false;
          error.value = 'Enter your PIN once to re-enable biometrics';
          return false;
        }
        setDbKey(storedKey);
        liveKey.value = true;
      }
      clearFailures();
      locked.value = false;
      hiddenAt = null;
      stopTicker();
      return true;
    } finally {
      busy.value = false;
    }
  }

  async function enableLock(pin: string): Promise<boolean> {
    if (settings.value !== null) return false;
    if (!isValidPin(pin)) {
      error.value = 'Enter a 4-digit PIN';
      return false;
    }
    busy.value = true;
    error.value = null;
    try {
      const salt = randomSalt();
      const [verifier, key] = await Promise.all([deriveVerifier(pin, salt), deriveDbKey(pin, salt)]);
      await encryptDatabase(key);
      liveKey.value = true;
      persist({ salt, verifier, biometric: false, failedAttempts: 0, cooldownUntil: null });
      return true;
    } catch {
      error.value = 'Could not turn on the lock';
      return false;
    } finally {
      busy.value = false;
    }
  }

  async function disableLock(pin: string): Promise<boolean> {
    const current = settings.value;
    if (current === null) return true;
    now.value = Date.now();
    if (throttled.value) {
      error.value = `Too many attempts · try again in ${formatCooldown(cooldownLeftMs.value)}`;
      return false;
    }
    busy.value = true;
    error.value = null;
    try {
      if (!(await verify(pin))) {
        registerFailure();
        error.value = 'Wrong PIN';
        return false;
      }
      if (encryptionSupported() && isDbEncrypted()) {
        const oldKey = await deriveDbKey(pin, current.salt);
        const parkedKey = randomSalt();
        await rekeyDatabase(oldKey, parkedKey);
        writeParkedDbKey(parkedKey);
        setDbKey(parkedKey);
      }
      clearBiometricDbKey();
      biometricKeyStored.value = false;
      liveKey.value = false;
      persist(null);
      locked.value = false;
      stopTicker();
      return true;
    } catch {
      error.value = 'Could not turn off the lock';
      return false;
    } finally {
      busy.value = false;
    }
  }

  async function changePin(oldPin: string, newPin: string): Promise<boolean> {
    const current = settings.value;
    if (current === null) return false;
    now.value = Date.now();
    if (throttled.value) {
      error.value = `Too many attempts · try again in ${formatCooldown(cooldownLeftMs.value)}`;
      return false;
    }
    if (!isValidPin(newPin)) {
      error.value = 'Enter a 4-digit PIN';
      return false;
    }
    busy.value = true;
    error.value = null;
    try {
      if (!(await verify(oldPin))) {
        registerFailure();
        error.value = 'Wrong PIN';
        return false;
      }
      const salt = randomSalt();
      const [oldKey, verifier, newKey] = await Promise.all([
        deriveDbKey(oldPin, current.salt),
        deriveVerifier(newPin, salt),
        deriveDbKey(newPin, salt),
      ]);
      await rekeyDatabase(oldKey, newKey);
      setDbKey(newKey);
      liveKey.value = true;
      if (current.biometric) {
        biometricKeyStored.value = saveBiometricDbKey(newKey);
      }
      persist({ ...current, salt, verifier, failedAttempts: 0, cooldownUntil: null });
      stopTicker();
      return true;
    } catch {
      error.value = 'Could not change the PIN';
      return false;
    } finally {
      busy.value = false;
    }
  }

  async function setBiometric(on: boolean): Promise<boolean> {
    const current = settings.value;
    if (current === null) return false;
    if (on) {
      if (!(await promptBiometric())) return false;
      const key = getDbKey();
      biometricKeyStored.value = key !== null ? saveBiometricDbKey(key) : false;
    } else {
      clearBiometricDbKey();
      biometricKeyStored.value = false;
    }
    persist({ ...current, biometric: on });
    return true;
  }

  function lockNow(): void {
    if (settings.value === null) return;
    setDbKey(null);
    liveKey.value = false;
    biometricKeyStored.value = settings.value.biometric && hasBiometricDbKey();
    void closeDb();
    locked.value = true;
    error.value = null;
    hiddenAt = null;
    now.value = Date.now();
    startTicker();
  }

  function noteHidden(): void {
    if (settings.value === null || locked.value) return;
    hiddenAt = Date.now();
  }

  function noteVisible(): void {
    if (settings.value === null || locked.value) return;
    if (shouldRelock(hiddenAt, Date.now())) {
      lockNow();
      return;
    }
    hiddenAt = null;
  }

  function clearError(): void {
    error.value = null;
  }

  return {
    locked,
    hydrated,
    busy,
    error,
    displayError,
    enabled,
    biometricAvailable,
    biometricLabel,
    biometricEnabled,
    biometricOffered,
    throttled,
    cooldownLeftMs,
    hydrate,
    refreshBiometry,
    unlockWithPin,
    unlockWithBiometric,
    enableLock,
    disableLock,
    changePin,
    setBiometric,
    lockNow,
    noteHidden,
    noteVisible,
    stopTicker,
    clearError,
  };
});
