/**
 * Bar fill to soft OKLab background + WCAG-contrasting label ink helpers.
 * Zero React, zero external dependencies.
 */

/**
 * Soft / pastel bar background from a solid color fill using OKLab mixing.
 * Keeps bars tinted while maintaining legibility for labels and crossing dependency strokes.
 */
export function softBarFill(fill: string, solidPercent = 28): string {
  const f = fill.trim()
  if (!f) return 'color-mix(in oklab, var(--page-selection, #4f46e5) 26%, var(--page-bg, white))'
  return `color-mix(in oklab, ${f} ${String(solidPercent)}%, var(--page-bg, white))`
}

/**
 * Pick light or dark label ink for a solid fill using WCAG relative luminance.
 */
export function contrastInk(fill: string): string {
  const hex = fill.trim()
  let r: number
  let g: number
  let b: number
  const m = hex.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (m?.[1]) {
    let h = m[1]
    if (h.length === 3) h = `${h[0] ?? '0'}${h[0] ?? '0'}${h[1] ?? '0'}${h[1] ?? '0'}${h[2] ?? '0'}${h[2] ?? '0'}`
    r = Number.parseInt(h.slice(0, 2), 16)
    g = Number.parseInt(h.slice(2, 4), 16)
    b = Number.parseInt(h.slice(4, 6), 16)
  } else {
    const rgb = hex.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i)
    if (rgb) {
      r = Number(rgb[1])
      g = Number(rgb[2])
      b = Number(rgb[3])
    } else {
      return '#111827'
    }
  }
  const lin = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  return luminance > 0.45 ? '#111827' : '#ffffff'
}

/** Label ink when the bar uses {@link softBarFill}. */
export function softBarInk(_fill?: string | null): string {
  return 'var(--page-fg, #111827)'
}

/** Resolve ink for solid-bar contrast. */
export function resolveBarInk(fill?: string | null): string {
  if (fill === null || fill === undefined || fill.trim() === '') return '#ffffff'
  return contrastInk(fill)
}

/** Hex accent map matching the database semantic chip palette (for contrast/OKLab bar tinting). */
export const CHIP_ACCENT_HEX: Readonly<Record<string, string>> = {
  default: '#6b7280',
  gray: '#6b7280',
  brown: '#9a6b4e',
  orange: '#ea580c',
  yellow: '#ca8a04',
  green: '#16a34a',
  blue: '#2563eb',
  purple: '#7c3aed',
  pink: '#db2777',
  red: '#dc2626',
}
