// @vitest-environment jsdom
// A trail too narrow for every crumb shows one leading ellipsis and the page you are on. Cutting each crumb
// down to a letter is honest but useless, so the whole trail is measured and replaced rather than squeezed.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { Breadcrumb } from './Breadcrumb'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const items = [{ label: 'Docs' }, { label: 'Plans' }, { label: 'Q1 2027 programme plan' }]

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
;(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver

/** jsdom lays nothing out, so the trail's two widths are set for it. */
function sizes(available: number, natural: number) {
  Object.defineProperty(HTMLOListElement.prototype, 'clientWidth', { configurable: true, get: () => available })
  Object.defineProperty(HTMLOListElement.prototype, 'scrollWidth', { configurable: true, get: () => natural })
}

function show() {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<Breadcrumb items={items} />))
  return { el, unmount: () => act(() => root.unmount()) }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('a trail that does not fit', () => {
  it('draws one leading ellipsis and the current page', () => {
    sizes(200, 400)
    const { el, unmount } = show()
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
    expect(text).toContain('…')
    expect(text).toContain('Q1 2027 programme plan')
    expect(text).not.toContain('Docs')
    expect(text).not.toContain('Plans')
    unmount()
  })

  it('draws every crumb when the whole trail fits', () => {
    sizes(800, 400)
    const { el, unmount } = show()
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
    expect(text).toContain('Docs')
    expect(text).toContain('Plans')
    expect(text).toContain('Q1 2027 programme plan')
    expect(text).not.toContain('…')
    unmount()
  })
})
