import { describe, expect, it } from 'vitest'
import { applyTheme, dark, essenceColors, light, resolveTheme, sheenColors } from './tokens'

describe('theme tokens (§5 · DESIGN-01)', () => {
  it('light palette matches the spec', () => {
    expect(light.primary).toBe('#1E3A6E')
    expect(light.onPrimary).toBe('#FCFCFD')
    expect(light.accent).toBe('#F6B51E')
    expect(light.onAccent).toBe('#16213A')
    expect(light.accentText).toBe('#9E6E00')
    expect(light.bg).toBe('#E9EEF5')
    expect(light.surface).toBe('#FFFFFF')
    expect(light.border).toBe('#CFD8E6')
    expect(light.elevatedBorder).toBe('#CFD8E6')
    expect(light.divider).toBe('#E2E8F2')
    expect(light.muted).toBe('#F1F5FA')
    expect(light.text).toBe('#141E35')
    expect(light.textDim).toBe('#526078')
    expect(light.danger).toBe('#C0392B')
    expect(light.success).toBe('#0D7A3F')
    expect(light.chartMuted).toBe('#D5DEEC')
  })

  it('dark palette matches the spec', () => {
    expect(dark.primary).toBe('#7FA3E0')
    expect(dark.onPrimary).toBe('#101725')
    expect(dark.accent).toBe('#FFC93E')
    expect(dark.onAccent).toBe('#16213A')
    expect(dark.accentText).toBe('#FFC93E')
    expect(dark.bg).toBe('#0A0F1A')
    expect(dark.surface).toBe('#141E33')
    expect(dark.border).toBe('#2B3B5C')
    expect(dark.elevatedBorder).toBe('#35415F')
    expect(dark.divider).toBe('#22304D')
    expect(dark.muted).toBe('#1D2B47')
    expect(dark.text).toBe('#F1F5FB')
    expect(dark.textDim).toBe('#93A4BE')
    expect(dark.danger).toBe('#F2746A')
    expect(dark.success).toBe('#4CC383')
    expect(dark.chartMuted).toBe('#3B5480')
  })

  it('enforces the flat-color invariant with zero gradients', () => {
    const allPaletteValues = [
      ...Object.values(light),
      ...Object.values(dark),
      ...essenceColors,
      ...sheenColors,
    ]
    for (const value of allPaletteValues) {
      expect(value).toMatch(/^#[0-9A-F]{6}$/i)
      expect(value.toLowerCase()).not.toContain('gradient')
    }
  })

  it('resolveTheme handles explicit and system preferences', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('offers 12 curated essence colors preserving the original 6 indices (0..5)', () => {
    expect(essenceColors).toEqual([
      '#B3282D',
      '#1E3A6E',
      '#0D7A3F',
      '#F6B51E',
      '#7A3FD0',
      '#E8641B',
      '#1C222D',
      '#0E7490',
      '#BE185D',
      '#2563EB',
      '#9A5B2F',
      '#5B687C',
    ])
  })

  it('offers 6 curated metallic sheen colors starting with Frost Silver', () => {
    expect(sheenColors).toEqual([
      '#FFFFFF',
      '#FFE08A',
      '#FBCFE8',
      '#BAE6FD',
      '#A7F3D0',
      '#FDBA74',
    ])
  })

  it('applyTheme writes CSS custom properties and the theme flag', () => {
    applyTheme('dark')
    const root = document.documentElement
    expect(root.style.getPropertyValue('--color-bg')).toBe(dark.bg)
    expect(root.style.getPropertyValue('--color-divider')).toBe(dark.divider)
    expect(root.style.getPropertyValue('--color-text')).toBe(dark.text)
    expect(root.dataset.theme).toBe('dark')

    applyTheme('light')
    expect(root.style.getPropertyValue('--color-bg')).toBe(light.bg)
    expect(root.style.getPropertyValue('--color-divider')).toBe(light.divider)
    expect(root.dataset.theme).toBe('light')
  })
})
