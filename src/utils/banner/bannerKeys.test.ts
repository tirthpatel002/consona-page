import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Repositioning a cover and setting its zoom were pointer-only: a drag on the banner and a drag on the track, with
 * no key between them. Both now answer the keyboard, and this holds the shape of that in place. It is a source
 * check rather than a rendered one because mounting this component in jsdom with a cover hangs the runner, so the
 * behaviour itself was measured in a browser instead.
 */
const source = readFileSync(new URL('./PageBanner.tsx', import.meta.url), 'utf8')

describe('repositioning a cover without a mouse', () => {
  it('makes the banner focusable with arrow keys only while it is in its edit layer', () => {
    expect(source).toContain('tabIndex={repositioning ? 0 : undefined}')
    expect(source).toContain("role={repositioning ? 'group' : undefined}")
    expect(source).toContain('Banner position: arrow keys move it')
    expect(source).toMatch(/ArrowLeft: \[-step, 0\][\s\S]{0,200}ArrowDown: \[0, step\]/)
  })

  it('gives the zoom track a slider role, a value and keys that change it', () => {
    expect(source).toContain("role=\"slider\"")
    expect(source).toContain('aria-valuenow={Math.round(zoom * 100)}')
    expect(source).toContain('aria-valuemin={Math.round(MIN_BANNER_ZOOM * 100)}')
    expect(source).toContain("event.key === 'ArrowUp' || event.key === 'ArrowRight'")
    expect(source).toContain('setZoom((current) => clampZoom(current + delta))')
  })
})

describe('the banner focus ring', () => {
  it('is designed, not the UA outline', () => {
    const css = readFileSync(new URL('./banner.css', import.meta.url), 'utf8')
    const start = css.indexOf('.app-banner:focus-visible')
    expect(start).toBeGreaterThan(-1)
    const rule = css.slice(start, css.indexOf('}', start))
    expect(rule).toContain('outline: 2px solid rgba(255, 255, 255, 0.95)')
    expect(rule).toContain('outline-offset: -3px')
  })
})

describe('the page title', () => {
  it('is rendered once, by the heading in the document, never by the banner', () => {
    // The banner used to render the same title as an h1 over the cover, cut at twenty characters, so the page
    // carried two headings and the shorter one read as a clip.
    expect(source).not.toContain('<h1')
    expect(source).not.toContain('truncateTitle')
  })
})
