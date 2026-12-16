// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { PageBanner } from './PageBanner'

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

  it('shows the cover and icon controls as ghosts above the breadcrumbs, revealed on hover', () => {
    const el = render('Notes')
    const actions = el.querySelector('.app-banner__actions')
    expect(actions?.textContent).toContain('Add cover')
    expect(actions?.textContent).toContain('Add icon')
    const css = readFileSync(resolve(process.cwd(), 'src/utils/banner/banner.css'), 'utf8')
    const rule = (selector: string) => {
      const start = css.indexOf(`${selector} {`)
      expect(start).toBeGreaterThan(-1)
      return css.slice(start, css.indexOf('}', start))
    }
    const ghosts = rule('.app-banner:not(.is-open) .app-banner__actions')
    expect(ghosts).toContain('opacity: 0')
    expect(ghosts).toContain('order: -1')
    expect(
      rule(
        '.app-banner:not(.is-open):hover .app-banner__actions,\n.app-banner:not(.is-open):focus-within .app-banner__actions',
      ),
    ).toContain('opacity: 1')
  })
})
