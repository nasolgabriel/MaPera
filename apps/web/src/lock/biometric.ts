import { Capacitor } from '@capacitor/core';
import { BiometricAuth, BiometryType, getBiometryName } from '@aparajita/capacitor-biometric-auth';

export interface BiometryStatus {
  available: boolean;
  label: string;
}

const UNAVAILABLE: BiometryStatus = { available: false, label: 'Biometrics' };

export async function biometryStatus(): Promise<BiometryStatus> {
  if (Capacitor.getPlatform() === 'web') return UNAVAILABLE;
  try {
    const info = await BiometricAuth.checkBiometry();
    if (!info.isAvailable || info.biometryType === BiometryType.none) return UNAVAILABLE;
    return { available: true, label: getBiometryName(info.biometryType) };
  } catch {
    return UNAVAILABLE;
  }
}

export async function promptBiometric(): Promise<boolean> {
  try {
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
