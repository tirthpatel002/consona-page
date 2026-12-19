// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDatabaseEngine, createMemoryDatabaseStore } from '../../database'
import { DatabaseHostProvider } from '../../database/ui/host'
import type { JsonObject } from '../../editor/core'
import { isSafeButtonHttpUrl, templateButtonBlock, TemplateButtonPageHostProvider, type TemplateButtonProps } from '.'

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

  it('opens the visual builder to customize icon and add/reorder/remove steps without JSON', async () => {
    const updateProps = vi.fn()
    const { host, unmount } = mount({ updateProps })
    await settle()

    act(() => {
      host.querySelector<HTMLButtonElement>('[aria-label="Configure button"]')?.click()
    })
    await settle()
    expect(document.body.querySelector('.page-tplbtn__builder')).not.toBeNull()

    // Pick an icon (avoid non-BMP emoji inside jsdom CSS attribute selectors).
    const rocketBtn = [...document.body.querySelectorAll<HTMLButtonElement>('.page-tplbtn__icon-opt')].find(
      (b) => b.getAttribute('aria-label') === 'Icon 🚀',
    )
    expect(rocketBtn).toBeDefined()
    act(() => {
      rocketBtn?.click()
    })
    expect(updateProps).toHaveBeenLastCalledWith(expect.objectContaining({ icon: '🚀' }))

    // Add an Insert blocks step.
    const addInsertBtn = [...document.body.querySelectorAll<HTMLButtonElement>('.page-tplbtn__add-step-btn')].find(
      (b) => b.textContent?.includes('Insert blocks'),
    )
    act(() => addInsertBtn?.click())
    const lastCall = updateProps.mock.calls.at(-1)?.[0] as TemplateButtonProps | undefined
    expect(lastCall?.steps).toHaveLength(1)
    expect(lastCall?.steps?.[0]?.type).toBe('insertBlocks')

    unmount()
  })

  it('uses an in-app confirmation dialog (never window.confirm) before running multi-step actions', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('window.confirm must never be called')
    })
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    const insertAfter = vi.fn((_nodes: readonly JsonObject[]) => true)
    const openPage = vi.fn()

    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'tasks_db', title: 'Tasks' })

    const validated = templateButtonBlock.validate({
      label: 'Run workflow',
      icon: '⚡',
      confirmMessage: 'Execute all workflow steps?',
      content: [],
      steps: [
        {
          id: 's1',
          type: 'insertBlocks',
          blocks: [
            { id: 'b1', kind: 'heading', level: 2, text: 'Sprint Notes' },
            { id: 'b2', kind: 'checklist', text: 'Review PRs' },
            { id: 'b3', kind: 'divider' },
          ],
        },
        { id: 's2', type: 'openUrl', url: 'https://example.com/docs' },
        { id: 's3', type: 'openUrl', url: 'javascript:alert(1)' },
        { id: 's4', type: 'openPage', pageId: 'page_123' },
        { id: 's5', type: 'addDatabaseRow', databaseId: 'tasks_db', title: 'New Action Item' },
      ],
    })
    if (!validated.ok) throw new Error('multi-step props should validate')

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() =>
      root.render(
        <DatabaseHostProvider host={{ store, engine }}>
          <TemplateButtonPageHostProvider host={{ openPage }}>
            {validated.render({
              editable: true,
              updateProps: () => {},
              selectBlock: () => {},
              insertAfter,
            })}
          </TemplateButtonPageHostProvider>
        </DatabaseHostProvider>,
      ),
    )
    await settle()

    // Click button -> opens in-app dialog, does NOT execute yet.
    act(() => host.querySelector<HTMLButtonElement>('.page-tplbtn__button')?.click())
    await settle()
    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="Confirm action"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.textContent).toContain('Execute all workflow steps?')
    expect(insertAfter).not.toHaveBeenCalled()
    expect(confirmSpy).not.toHaveBeenCalled()

    // Cancel aborts without running.
    act(() => dialog?.querySelector<HTMLButtonElement>('.page-tplbtn__dialog-cancel')?.click())
    await settle()
    expect(document.body.querySelector('[role="dialog"][aria-label="Confirm action"]')).toBeNull()
    expect(insertAfter).not.toHaveBeenCalled()

    // Click again and Confirm -> runs all safe steps and blocks unsafe URL.
    act(() => host.querySelector<HTMLButtonElement>('.page-tplbtn__button')?.click())
    await settle()
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.page-tplbtn__dialog-confirm')?.click()
      await new Promise<void>((r) => setTimeout(r, 40))
    })

    expect(insertAfter).toHaveBeenCalledTimes(1)
    expect(insertAfter.mock.calls[0]?.[0]).toHaveLength(3)
    expect(openSpy).toHaveBeenCalledTimes(1)
    expect(openSpy).toHaveBeenCalledWith('https://example.com/docs', '_blank', 'noopener,noreferrer')
    expect(openPage).toHaveBeenCalledWith('page_123')

    const rows = await store.listRows('tasks_db')
    expect(rows).toHaveLength(1)
    expect(Object.values(rows[0].values)).toContain('New Action Item')
    expect(isSafeButtonHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeButtonHttpUrl('https://example.com')).toBe(true)

    act(() => root.unmount())
    confirmSpy.mockRestore()
    openSpy.mockRestore()
  })
})
