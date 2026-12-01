/**
 * Design tokens — README §5 (DECIDED: Palette A, bright).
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
  accentText: '#C08A0A',
  bg: '#F6F7F9',
  surface: '#FCFCFD',
  border: '#DDE2EA',
  elevatedBorder: '#DDE2EA',
  muted: '#EEF0F4',
  text: '#16213A',
  textDim: '#5B6577',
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
  bg: '#101725',
  surface: '#1A2338',
  border: '#26304A',
  elevatedBorder: '#35415F',
  muted: '#212C45',
  text: '#E7ECF5',
  textDim: '#8B97AD',
  danger: '#E06055',
  success: '#3FA06B',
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
