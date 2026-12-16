// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { JsonObject } from '../../editor/core'
import { templateButtonBlock } from '.'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))

function mount({
  props = { label: 'Add a section', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }] },
  insertAfter,
  updateProps,
}: {
  readonly props?: { readonly label: string; readonly content: readonly JsonObject[] }
  readonly insertAfter?: (nodes: readonly JsonObject[]) => boolean
  readonly updateProps?: (next: JsonObject) => void
} = {}) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const validated = templateButtonBlock.validate(props)
  if (!validated.ok) throw new Error('template button props should validate')
  act(() =>
    root.render(
      <>
        {validated.render({
          editable: true,
          updateProps: updateProps ?? (() => {}),
          selectBlock: () => {},
          ...(insertAfter ? { insertAfter } : {}),
        })}
      </>,
    ),
  )
  return { host, unmount: () => act(() => root.unmount()) }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('template button block', () => {
  it('inserts its configured content after the block on click', async () => {
    const insertAfter = vi.fn((_nodes: readonly JsonObject[]) => true)
    const { host, unmount } = mount({ insertAfter })
    await settle()
    const button = host.querySelector<HTMLButtonElement>('.page-tplbtn__button')
    expect(button?.textContent).toContain('Add a section')
    act(() => button?.click())
    expect(insertAfter).toHaveBeenCalledTimes(1)
    const nodes = insertAfter.mock.calls[0][0]
    expect(nodes).toHaveLength(1)
    expect(nodes[0]).toMatchObject({ type: 'paragraph' })
    unmount()
  })

  it('shows its label once, and edits it in place', async () => {
    const updateProps = vi.fn()
    const { host, unmount } = mount({ updateProps })
    await settle()
    // One name on screen: the button, with no second field repeating it.
    expect(host.textContent?.match(/Add a section/g)).toHaveLength(1)
    expect(host.querySelector('.page-tplbtn__label')).toBeNull()
    const button = host.querySelector<HTMLButtonElement>('.page-tplbtn__button')
    act(() => {
      button?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    await settle()
    const input = host.querySelector<HTMLInputElement>('.page-tplbtn__label')
    expect(input).not.toBeNull()
    if (!input) return
    expect(host.querySelector('.page-tplbtn__button')).toBeNull()
    act(() => {
      input.value = '  Weekly review  '
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    await settle()
    expect(updateProps).toHaveBeenCalledTimes(1)
    expect(updateProps.mock.calls[0][0]).toMatchObject({ label: 'Weekly review' })
    unmount()
  })

  it('rejects an empty label instead of renaming to nothing', async () => {
    const updateProps = vi.fn()
    const { host, unmount } = mount({ updateProps })
    await settle()
    const button = host.querySelector<HTMLButtonElement>('.page-tplbtn__button')
    act(() => {
      button?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    await settle()
    const input = host.querySelector<HTMLInputElement>('.page-tplbtn__label')
    if (!input) throw new Error('the label field should open for editing')
    act(() => {
      input.value = '   '
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    await settle()
    expect(updateProps).not.toHaveBeenCalled()
    unmount()
  })

  it('disables the button when no content is configured', async () => {
    const { host, unmount } = mount({ props: { label: 'Empty', content: [] } })
    await settle()
    expect(host.querySelector<HTMLButtonElement>('.page-tplbtn__button')?.disabled).toBe(true)
    unmount()
  })

  it('ships a sensible default template and validates bad props away', () => {
    const created = templateButtonBlock.createProps()
    expect((created as { label: string }).label).toBe('Add a section')
    expect(templateButtonBlock.validate({ label: '', content: [] }).ok).toBe(false)
    expect(templateButtonBlock.validate({ label: 'X', content: 'nope' }).ok).toBe(false)
  })
})
