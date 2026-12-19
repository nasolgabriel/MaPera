export interface MaperaNativeBridge {
  shareTextFile?: (filename: string, content: string, mimeType: string) => void;
  setStatusBarDark?: (isDark: boolean) => void;
}

declare global {
  interface Window {
    MaperaNative?: MaperaNativeBridge;
  }
}
