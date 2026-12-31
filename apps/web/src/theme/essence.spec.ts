import { describe, expect, it } from 'vitest'
import { essenceColors, sheenColors } from './tokens'
import {
  ESSENCE_CACHE_MAX,
  essenceCacheSize,
  essenceFor,
  essenceGradient,
  essenceInk,
  essenceShades,
  essenceShadow,
  essenceVars,
  sheenVars,
} from './essence'

const SPEC_RED_LADDER = ['#B3282D', '#CF5A5E', '#E59A9C', '#F6DCDD']
const TOLERANCE = 6

function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function relativeLuminance(hex: string): number {
  const linear = channels(hex)
    .map((c) => c / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)))
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!
}

function saturation(hex: string): number {
  const [r, g, b] = channels(hex)
  return Math.max(r, g, b) - Math.min(r, g, b)
}

describe('essence shade derivation (§5)', () => {
  it('returns the base plus three lighter steps', () => {
    const ladder = essenceShades('#B3282D')
    expect(ladder).toHaveLength(4)
    expect(ladder[0]).toBe('#B3282D')
  })

  it('lands within 6/255 per channel of §5’s worked red ladder', () => {
    const ladder = essenceShades('#B3282D')
    for (let rung = 0; rung < 4; rung += 1) {
      const got = channels(ladder[rung]!)
      const want = channels(SPEC_RED_LADDER[rung]!)
      for (let c = 0; c < 3; c += 1) {
        expect(Math.abs(got[c]! - want[c]!)).toBeLessThanOrEqual(TOLERANCE)
      }
    }
  })

  it('lightens monotonically for every one of the 12 curated colors', () => {
    for (const color of essenceColors) {
      const ladder = essenceShades(color)
      const luminances = ladder.map(relativeLuminance)
      for (let i = 1; i < 4; i += 1) {
        expect(luminances[i]!).toBeGreaterThan(luminances[i - 1]!)
      }
      expect(luminances[3]!).toBeGreaterThan(0.6)
    }
  })

  it('washes out saturation as it lightens, never inflating it', () => {
    for (const color of essenceColors) {
      const ladder = essenceShades(color)
      expect(saturation(ladder[2]!)).toBeLessThan(saturation(ladder[0]!))
      expect(saturation(ladder[3]!)).toBeLessThan(saturation(ladder[2]!))
    }
  })

  it('emits in-gamut 6-digit hex for every rung', () => {
    for (const color of essenceColors) {
      for (const rung of essenceShades(color)) {
        expect(rung).toMatch(/^#[0-9A-F]{6}$/)
      }
    }
  })

  it('is pure — same input, same ladder', () => {
    expect(essenceShades('#0D7A3F')).toEqual(essenceShades('#0D7A3F'))
  })

  it('falls back to navy on an unparsable colour instead of emitting garbage', () => {
    expect(essenceShades('not-a-color')).toEqual(essenceShades('#1E3A6E'))
    expect(essenceShades('#ABC')).toEqual(essenceShades('#1E3A6E'))
  })

  it('normalises case so a lowercase pick ladders identically', () => {
    expect(essenceShades('#b3282d')).toEqual(essenceShades('#B3282D'))
  })

  it('essenceFor serves the base in light and the first lighter step in dark (F1)', () => {
    const ladder = essenceShades('#B3282D')
    expect(essenceFor('#B3282D', 'light')).toBe(ladder[0])
    expect(essenceFor('#B3282D', 'dark')).toBe(ladder[1])
  })

  it('essenceVars exposes the whole ladder as CSS custom properties', () => {
    const ladder = essenceShades('#7A3FD0')
    expect(essenceVars('#7A3FD0')).toEqual({
      '--e0': ladder[0],
      '--e1': ladder[1],
      '--e2': ladder[2],
      '--e3': ladder[3],
    })
  })

  it('bounds the shade memoization cache to ESSENCE_CACHE_MAX entries', () => {
    for (let i = 0; i < ESSENCE_CACHE_MAX + 32; i += 1) {
      const hex = `#${i.toString(16).padStart(6, '0')}`
      expect(essenceShades(hex)).toHaveLength(4)
    }
    expect(essenceCacheSize()).toBeLessThanOrEqual(ESSENCE_CACHE_MAX)
  })
})

describe('essenceInk contrast helper (DESIGN-01)', () => {
  it('computes high-contrast ink for all 12 essenceColors in light and dark modes', () => {
    for (const color of essenceColors) {
      for (const mode of ['light', 'dark'] as const) {
        const shade = essenceFor(color, mode)
        const expected = relativeLuminance(shade) > 0.36 ? '#141E35' : '#FFFFFF'
        expect(essenceInk(shade)).toBe(expected)
      }
    }

    expect(essenceInk(essenceFor('#F6B51E', 'light'))).toBe('#141E35')
    expect(essenceInk(essenceFor('#F6B51E', 'dark'))).toBe('#141E35')

    expect(essenceInk(essenceFor('#B3282D', 'light'))).toBe('#FFFFFF')
    expect(essenceInk(essenceFor('#1E3A6E', 'light'))).toBe('#FFFFFF')
    expect(essenceInk(essenceFor('#0D7A3F', 'light'))).toBe('#FFFFFF')
    expect(essenceInk(essenceFor('#7A3FD0', 'light'))).toBe('#FFFFFF')
    expect(essenceInk(essenceFor('#E8641B', 'light'))).toBe('#FFFFFF')
    expect(essenceInk(essenceFor('#1C222D', 'light'))).toBe('#FFFFFF')
    expect(essenceInk(essenceFor('#0E7490', 'light'))).toBe('#FFFFFF')
    expect(essenceInk(essenceFor('#BE185D', 'light'))).toBe('#FFFFFF')
    expect(essenceInk(essenceFor('#2563EB', 'light'))).toBe('#FFFFFF')
    expect(essenceInk(essenceFor('#9A5B2F', 'light'))).toBe('#FFFFFF')
    expect(essenceInk(essenceFor('#5B687C', 'light'))).toBe('#FFFFFF')
  })

  it('respects the 0.36 relative luminance threshold boundary', () => {
    expect(relativeLuminance('#A1A1A1')).toBeLessThanOrEqual(0.36)
    expect(relativeLuminance('#A2A2A2')).toBeGreaterThan(0.36)
    expect(essenceInk('#A1A1A1')).toBe('#FFFFFF')
    expect(essenceInk('#A2A2A2')).toBe('#141E35')
    expect(essenceInk('#000000')).toBe('#FFFFFF')
    expect(essenceInk('#FFFFFF')).toBe('#141E35')
  })

  it('handles lowercase/whitespace inputs and falls back to #FFFFFF on invalid colors', () => {
    expect(essenceInk('  #f6b51e  ')).toBe('#141E35')
    expect(essenceInk('not-a-color')).toBe('#FFFFFF')
    expect(essenceInk('#ABC')).toBe('#FFFFFF')
    expect(essenceInk('')).toBe('#FFFFFF')
  })
})

describe('tactile sheen helpers (essenceGradient, essenceShadow, sheenVars)', () => {
  const GRADIENT_RE =
    /^linear-gradient\(140deg, (#[0-9A-F]{6}) 0%, (#[0-9A-F]{6}) 60%, (#[0-9A-F]{6}) 100%\)$/

  it('essenceGradient emits a valid 140deg 3-stop gradient with topLeft >= mid >= bottomRight luminance across all 12 colors', () => {
    for (const color of essenceColors) {
      const gradient = essenceGradient(color)
      const match = GRADIENT_RE.exec(gradient)
      expect(match).not.toBeNull()
      const [, topLeft, mid, bottomRight] = match!
      expect(relativeLuminance(topLeft!)).toBeGreaterThanOrEqual(relativeLuminance(mid!))
      expect(relativeLuminance(mid!)).toBeGreaterThanOrEqual(relativeLuminance(bottomRight!))
      expect(essenceGradient(color)).toBe(gradient)
    }
  })

  it('essenceGradient falls back to navy on invalid hex inputs and normalizes case/whitespace', () => {
    const navyGradient = essenceGradient('#1E3A6E')
    expect(essenceGradient('not-a-color')).toBe(navyGradient)
    expect(essenceGradient('#ABC')).toBe(navyGradient)
    expect(essenceGradient('')).toBe(navyGradient)
    expect(essenceGradient('  #1e3a6e  ')).toBe(navyGradient)
  })

  it('essenceShadow emits an rgba(..., 0.42) ambient elevation shadow and falls back to navy', () => {
    expect(essenceShadow('#B3282D')).toBe('rgba(179, 40, 45, 0.42)')
    expect(essenceShadow('  #1c222d  ')).toBe('rgba(28, 34, 45, 0.42)')
    expect(essenceShadow('invalid')).toBe('rgba(30, 58, 110, 0.42)')

    for (const color of essenceColors) {
      const [r, g, b] = channels(color)
      expect(essenceShadow(color)).toBe(`rgba(${r}, ${g}, ${b}, 0.42)`)
    }
  })

  it('sheenVars defaults null and invalid hexes to Frost Silver (255, 255, 255)', () => {
    const frost = {
      '--sheen-core': 'rgba(255, 255, 255, 0.55)',
      '--sheen-ribbon': 'rgba(255, 255, 255, 0.16)',
      '--sheen-corner': 'rgba(255, 255, 255, 0.24)',
      '--sheen-edge': 'rgba(255, 255, 255, 0.34)',
      '--sheen-ring': 'rgba(255, 255, 255, 0.65)',
    }
    expect(sheenVars(null)).toEqual(frost)
    expect(sheenVars('not-a-color')).toEqual(frost)
    expect(sheenVars('#FFF')).toEqual(frost)
    expect(sheenVars('')).toEqual(frost)
  })

  it('sheenVars emits exact RGBA CSS variables for all 6 sheenColors and custom hexes', () => {
    for (const hex of sheenColors) {
      const [r, g, b] = channels(hex)
      expect(sheenVars(hex)).toEqual({
        '--sheen-core': `rgba(${r}, ${g}, ${b}, 0.55)`,
        '--sheen-ribbon': `rgba(${r}, ${g}, ${b}, 0.16)`,
        '--sheen-corner': `rgba(${r}, ${g}, ${b}, 0.24)`,
        '--sheen-edge': `rgba(${r}, ${g}, ${b}, 0.34)`,
        '--sheen-ring': `rgba(${r}, ${g}, ${b}, 0.65)`,
      })
    }

    expect(sheenVars('  #ffe08a  ')).toEqual({
      '--sheen-core': 'rgba(255, 224, 138, 0.55)',
      '--sheen-ribbon': 'rgba(255, 224, 138, 0.16)',
      '--sheen-corner': 'rgba(255, 224, 138, 0.24)',
      '--sheen-edge': 'rgba(255, 224, 138, 0.34)',
      '--sheen-ring': 'rgba(255, 224, 138, 0.65)',
    })
  })
})
