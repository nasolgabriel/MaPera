import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

export async function openExternalUrl(event: MouseEvent, url: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  event.preventDefault();
  try {
    await Browser.open({ url });
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
