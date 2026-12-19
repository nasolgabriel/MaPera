import { Capacitor } from '@capacitor/core';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { applyTheme, resolveTheme, type ThemeMode, type ThemePreference } from '../theme/tokens';
import { readThemePreference, writeThemePreference } from '../theme/themeSettings';

export const useThemeStore = defineStore('theme', () => {
  const preference = ref<ThemePreference>('system');
  const systemDark = ref(false);
  const hydrated = ref(false);
  let listenerBound = false;

  const resolved = computed<ThemeMode>(() => resolveTheme(preference.value, systemDark.value));

  function syncDom(): void {
    const isDark = resolved.value === 'dark';
    applyTheme(resolved.value);
    if (typeof window !== 'undefined') {
      window.MaperaNative?.setStatusBarDark?.(isDark);
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
        const sysBars = (
          window as unknown as {
            Capacitor?: {
              Plugins?: {
                SystemBars?: { setStyle?: (opts: { style: string }) => Promise<void> };
              };
            };
          }
        ).Capacitor?.Plugins?.SystemBars;
        void sysBars?.setStyle?.({ style: isDark ? 'DARK' : 'LIGHT' })?.catch(() => {});
      }
    }
  }

  function hydrate(): void {
    if (!hydrated.value) {
      preference.value = readThemePreference();
      hydrated.value = true;
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      systemDark.value = media.matches;
      if (!listenerBound) {
        listenerBound = true;
        media.addEventListener('change', (e) => {
          systemDark.value = e.matches;
          syncDom();
        });
      }
    }
    syncDom();
  }

  function setPreference(next: ThemePreference): void {
    preference.value = next;
    writeThemePreference(next);
    syncDom();
  }

  return {
    preference,
    systemDark,
    resolved,
    hydrated,
    hydrate,
    setPreference,
  };
});
