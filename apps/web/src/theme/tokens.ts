/**
 * Design tokens — README §5 (DECIDED: Sample A — Refined Classic).
 * Navy + Saffron. Flat colors only, NO gradients anywhere.
 * Saffron marks money moments only (≤ ~10% of any screen).
 */

export interface ThemeTokens {
  primary: string
  onPrimary: string
  accent: string
  onAccent: string
  accentText: string
  bg: string
  surface: string
  border: string
  elevatedBorder: string
  divider: string
  muted: string
  text: string
  textDim: string
  /** Budget bar >100% state (§5 rules) */
  danger: string
  success: string
  chartMuted: string
}

export const light: ThemeTokens = {
  primary: '#1E3A6E',
  onPrimary: '#FCFCFD',
  accent: '#F6B51E',
  onAccent: '#16213A',
  accentText: '#9E6E00',
  bg: '#E9EEF5',
  surface: '#FFFFFF',
  border: '#CFD8E6',
  elevatedBorder: '#CFD8E6',
  divider: '#E2E8F2',
  muted: '#F1F5FA',
  text: '#141E35',
  textDim: '#526078',
  danger: '#C0392B',
  success: '#0D7A3F',
  chartMuted: '#D5DEEC',
}

export const dark: ThemeTokens = {
  primary: '#7FA3E0',
  onPrimary: '#101725',
  accent: '#FFC93E',
  onAccent: '#16213A',
  accentText: '#FFC93E',
  bg: '#0A0F1A',
  surface: '#141E33',
  border: '#2B3B5C',
  elevatedBorder: '#35415F',
  divider: '#22304D',
  muted: '#1D2B47',
  text: '#F1F5FB',
  textDim: '#93A4BE',
  danger: '#F2746A',
  success: '#4CC383',
  chartMuted: '#3B5480',
}

/**
 * Essence colors — §5 (DECIDED). Each account picks ONE of these 6.
 */
export const essenceColors = [
  '#B3282D', // red
  '#1E3A6E', // navy
  '#0D7A3F', // green
  '#F6B51E', // saffron
  '#7A3FD0', // purple
  '#E8641B', // orange
] as const

export type EssenceColor = (typeof essenceColors)[number]

export type ThemeMode = 'light' | 'dark'
export type ThemePreference = 'system' | 'light' | 'dark'

export function resolveTheme(pref: ThemePreference, systemDark: boolean): ThemeMode {
  if (pref === 'system') return systemDark ? 'dark' : 'light'
  return pref
}

/** Writes the token set as CSS custom properties on <html> (--color-*). */
export function applyTheme(mode: ThemeMode): void {
  const tokens = mode === 'dark' ? dark : light
  const root = document.documentElement
  for (const [name, value] of Object.entries(tokens)) {
    root.style.setProperty(`--color-${name}`, value)
  }
  root.dataset.theme = mode
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', mode === 'dark' ? dark.bg : light.primary)
}
