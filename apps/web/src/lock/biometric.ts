import { Capacitor } from '@capacitor/core';

export interface BiometryStatus {
  available: boolean;
  label: string;
}

const UNAVAILABLE: BiometryStatus = { available: false, label: 'Biometrics' };

export async function biometryStatus(): Promise<BiometryStatus> {
  if (Capacitor.getPlatform() === 'web') return UNAVAILABLE;
  try {
    const { BiometricAuth, BiometryType, getBiometryName } = await import(
      '@aparajita/capacitor-biometric-auth'
    );
    const info = await BiometricAuth.checkBiometry();
    if (!info.isAvailable || info.biometryType === BiometryType.none) return UNAVAILABLE;
    return { available: true, label: getBiometryName(info.biometryType) };
  } catch {
    return UNAVAILABLE;
  }
}

export async function promptBiometric(): Promise<boolean> {
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth');
    await BiometricAuth.authenticate({
      cancelTitle: 'Use PIN',
      androidTitle: 'Unlock MaPera',
      allowDeviceCredential: false,
    });
    return true;
  } catch {
    return false;
  }
}

export function saveBiometricDbKey(key: string): boolean {
  if (typeof window === 'undefined' || typeof window.MaperaNative?.saveBiometricDbKey !== 'function') {
    return false;
  }
  try {
    return window.MaperaNative.saveBiometricDbKey(key) === true;
  } catch {
    return false;
  }
}

export function loadBiometricDbKey(): string | null {
  if (typeof window === 'undefined' || typeof window.MaperaNative?.loadBiometricDbKey !== 'function') {
    return null;
  }
  try {
    const key = window.MaperaNative.loadBiometricDbKey();
    return typeof key === 'string' && key.length > 0 ? key : null;
  } catch {
    return null;
  }
}

export function hasBiometricDbKey(): boolean {
  if (typeof window === 'undefined' || typeof window.MaperaNative?.hasBiometricDbKey !== 'function') {
    return false;
  }
  try {
    return window.MaperaNative.hasBiometricDbKey() === true;
  } catch {
    return false;
  }
}

export function clearBiometricDbKey(): void {
  if (typeof window === 'undefined' || typeof window.MaperaNative?.clearBiometricDbKey !== 'function') {
    return;
  }
  try {
    window.MaperaNative.clearBiometricDbKey();
  } catch {
    return;
  }
}
