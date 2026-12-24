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
