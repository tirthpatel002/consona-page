// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { PageBanner } from './PageBanner'
import { PageTitleGhosts } from './PageTitleGhosts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ''
  window.localStorage.clear()
})

const render = (title: string) => {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<PageBanner documentId="page-1" title={title} />))
  return el
}

describe('the page bar', () => {
  it('carries breadcrumbs, and leaves the page title to the heading below', () => {
    const el = render('Q1 2027 programme plan')
    const crumbs = el.querySelector('nav[aria-label="Breadcrumb"]')
    expect(crumbs).not.toBeNull()
    expect(crumbs?.textContent).toContain('Pages')
    expect(crumbs?.textContent).toContain('Q1 2027 programme plan')
    expect(el.querySelector('h1')).toBeNull()
  })

  it('keeps the cover and icon controls out of the collapsed bar by rule', () => {
    // jsdom applies no stylesheet, so the rule is what gets checked: the collapsed bar shows breadcrumbs only.
    const css = readFileSync(resolve(process.cwd(), 'src/utils/banner/banner.css'), 'utf8')
    const start = css.indexOf('.app-banner:not(.is-open) .app-banner__actions {')
    expect(start).toBeGreaterThan(-1)
    expect(css.slice(start, css.indexOf('}', start))).toContain('display: none')
  })
})

describe('the title controls in the page', () => {
  it('sits above the title as ghosts, revealed when the pointer is on the title', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<PageTitleGhosts documentId="page-1" />))
    const buttons = [...el.querySelectorAll('.page-title-ghosts__btn')].map((b) => (b.textContent ?? '').trim())
    expect(buttons).toEqual(['Add cover', 'Add icon'])
    const css = readFileSync(resolve(process.cwd(), 'src/utils/banner/banner.css'), 'utf8')
    const rule = (selector: string) => {
      const start = css.indexOf(`${selector} {`)
      expect(start).toBeGreaterThan(-1)
      return css.slice(start, css.indexOf('}', start))
    }
    expect(rule('.page-title-ghosts')).toContain('opacity: 0')
    expect(
      rule(
        '.page-document:has(h1:hover) .page-title-ghosts,\n.page-title-ghosts:hover,\n.page-title-ghosts:focus-within',
      ),
    ).toContain('opacity: 1')
    expect(rule('.app-banner:not(.is-open) .app-banner__actions')).toContain('display: none')
  })
})
