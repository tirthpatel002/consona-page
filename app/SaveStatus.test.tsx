// @vitest-environment jsdom
import { act, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import type { Editor } from '@tiptap/core'
import { SaveStatus } from './SaveStatus'
import { dismissToast, getToast } from './toast'
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const editorWith = (status: string): Editor =>
  ({ storage: { docPersistence: { status, message: '', subscribe: () => () => undefined } } }) as unknown as Editor

const mount = (node: ReactElement) => {
  const host = document.createElement('div')
  const root = createRoot(host)
  act(() => root.render(node))
  const text = getToast()?.text ?? ''
  act(() => root.unmount())
  return text
}

afterEach(() => {
  dismissToast()
})

describe('SaveStatus', () => {
  it('says nothing at all for a save that worked', () => {
    // A toast for every successful save landed over the page's content, which is where the reader looks.
    expect(mount(<SaveStatus editor={editorWith('saved')} errorHost={null} />)).toBe('')
  })
  it('says nothing while it is saving either', () => {
    expect(mount(<SaveStatus editor={editorWith('saving')} errorHost={null} />)).toBe('')
  })
  it('says in the page that a saved body left the page lock unsaved', () => {
    const host = document.createElement('div')
    const root = createRoot(host)
    act(() => root.render(<SaveStatus editor={editorWith('saved')} errorHost={null} settingsFailed />))
    expect(host.textContent).toContain('Saved, page lock not saved')
    act(() => root.unmount())
  })
})
