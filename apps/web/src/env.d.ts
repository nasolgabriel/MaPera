export interface MaperaNativeBridge {
  shareTextFile?: (filename: string, content: string, mimeType: string) => void;
  setStatusBarDark?: (isDark: boolean) => void;
}

interface CapacitorSystemBarsPlugin {
  setStyle?: (opts: { style: string }) => Promise<void>;
}

declare global {
  interface Window {
    MaperaNative?: MaperaNativeBridge;
    Capacitor?: {
      Plugins?: {
        SystemBars?: CapacitorSystemBarsPlugin;
      };
    };
  }
}
