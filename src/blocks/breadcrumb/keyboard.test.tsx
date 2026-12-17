// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { Breadcrumb } from './Breadcrumb'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ''
})

/**
 * The trail was a press target with no key between it: a nav with an onClick and nothing to focus. Enter and
 * Space now do what the click does, and the trail is in the tab order only while it can be edited.
 */
const render = (onEdit?: (next: readonly { label: string }[]) => boolean) => {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<Breadcrumb items={[{ label: 'Pages' }, { label: 'Q1 plan' }]} onEdit={onEdit} />))
  return el
}

describe('the breadcrumb trail', () => {
  it('is a focusable button while it can be edited, and opens the editor on Enter', async () => {
    const el = render(() => true)
    const nav = el.querySelector('nav[aria-label="Breadcrumb"]')
    expect(nav?.getAttribute('role')).toBe('button')
    expect(nav?.getAttribute('tabindex')).toBe('0')
    act(() => {
      nav?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await act(async () => {})
    // Enter opens the inline editor, which replaces the trail with its field.
    expect(el.querySelector('.page-breadcrumb--editing')).not.toBeNull()
  })

  it('is not a button when the trail cannot be edited', () => {
    const el = render(undefined)
    const nav = el.querySelector('nav[aria-label="Breadcrumb"]')
    expect(nav?.getAttribute('role')).toBeNull()
    expect(nav?.getAttribute('tabindex')).toBeNull()
  })
})
