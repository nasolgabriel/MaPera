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

export const essenceColors = [
  '#B3282D', // 0: Crimson Red
  '#1E3A6E', // 1: Royal Navy
  '#0D7A3F', // 2: Emerald Green
  '#F6B51E', // 3: Saffron Gold
  '#7A3FD0', // 4: Royal Purple
  '#E8641B', // 5: Sunset Orange
  '#1C222D', // 6: Obsidian Black
  '#0E7490', // 7: Ocean Teal
  '#BE185D', // 8: Berry Rose
  '#2563EB', // 9: Cobalt Blue
  '#9A5B2F', // 10: Warm Bronze
  '#5B687C', // 11: Platinum Slate
] as const

export type EssenceColor = (typeof essenceColors)[number]

export const sheenColors = [
  '#FFFFFF', // Frost Silver (also default when sheen_color is null)
  '#FFE08A', // Champagne Gold
  '#FBCFE8', // Rose Gold
  '#BAE6FD', // Ice Blue
  '#A7F3D0', // Mint Glow
  '#FDBA74', // Warm Amber
] as const

export type SheenColor = (typeof sheenColors)[number]

export type ThemeMode = 'light' | 'dark'
export type ThemePreference = 'system' | 'light' | 'dark'

export function resolveTheme(pref: ThemePreference, systemDark: boolean): ThemeMode {
  if (pref === 'system') return systemDark ? 'dark' : 'light'
  return pref
}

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
