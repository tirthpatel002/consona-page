// @vitest-environment jsdom
import type { JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  composePlugins,
  createMemorySettingsStorage,
  createSettingsStore,
  PageEditor,
  usePageController,
} from '../src/editor/core'
import { extractSlides, PresentationMode } from './PresentationMode'
import { countDocumentText } from './wordCount'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ''
})

describe('wordCount', () => {
  it('counts words and characters across paragraphs and inline mentions', () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        { type: 'pageTitle', content: [{ type: 'text', text: 'Quarterly Review' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Met with ' },
            { type: 'mention', attrs: { kind: 'person', id: 'u1', label: 'Maya' } },
            { type: 'text', text: ' today.' },
          ],
        },
      ],
    }
    const stats = countDocumentText(doc)
    expect(stats.words).toBe(6) // Quarterly Review Met with Maya today.
    expect(stats.chars).toBeGreaterThan(20)
    expect(countDocumentText({ type: 'doc', content: [{ type: 'paragraph' }] })).toEqual({ words: 0, chars: 0 })
  })
})

describe('PresentationMode', () => {
  const sampleDoc: JSONContent = {
    type: 'doc',
    content: [
      { type: 'pageTitle', content: [{ type: 'text', text: 'Q4 Launch Deck' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Executive summary' }] },
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Goals' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Deliver Phase 3' }] },
      { type: 'horizontalRule' },
      { type: 'paragraph', content: [{ type: 'text', text: 'Divider slide body' }] },
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Next Steps' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Ship to production' }] },
    ],
  }

  it('splits slides at pageTitle, H1/H2 headings, and horizontal dividers', () => {
    const slides = extractSlides(sampleDoc, 'Fallback')
    expect(slides).toHaveLength(4)
    expect(slides[0]).toMatchObject({ title: 'Q4 Launch Deck', isCover: true })
    expect(slides[1]?.title).toBe('Goals')
    expect(slides[2]?.title).toBe('')
    expect(slides[3]?.title).toBe('Next Steps')
  })

  it('supports ArrowRight, ArrowLeft, and Escape keyboard navigation with slide counter', () => {
    const onClose = vi.fn()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    act(() => root.render(<PresentationMode doc={sampleDoc} fallbackTitle="Q4 Launch Deck" onClose={onClose} />))

    const counter = () => host.querySelector('.app-presentation__counter')?.textContent?.trim()
    expect(counter()).toBe('1 / 4')
    expect(host.textContent).toContain('Q4 Launch Deck')

    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })))
    expect(counter()).toBe('2 / 4')
    expect(host.textContent).toContain('Goals')

    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })))
    expect(counter()).toBe('3 / 4')
    expect(host.textContent).toContain('Divider slide body')

    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })))
    expect(counter()).toBe('2 / 4')

    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(onClose).toHaveBeenCalledOnce()

    act(() => root.unmount())
  })
})

describe('PageEditor layout attributes', () => {
  it('applies data-full-width, data-small-text, and data-font reactively from PageSettingsStore', async () => {
    const settings = createSettingsStore(createMemorySettingsStorage())
    await settings.set('doc-layout', { fullWidth: true, smallText: true, fontStyle: 'serif' })
    const registry = composePlugins([{ id: 'base', extensions: [StarterKit] }])

    function Harness() {
      const page = usePageController({
        registry,
        initialContent: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }] },
        documentId: 'doc-layout',
        settings,
      })
      return <PageEditor page={page} />
    }

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(<Harness />)
      await Promise.resolve()
      await Promise.resolve()
    })

    const shell = host.querySelector('.page-shell')
    expect(shell?.getAttribute('data-full-width')).toBe('true')
    expect(shell?.getAttribute('data-small-text')).toBe('true')
    expect(shell?.getAttribute('data-font')).toBe('serif')

    // Updating settings updates the surface live without remounting.
    await act(async () => {
      await settings.set('doc-layout', { fontStyle: 'mono', fullWidth: false })
    })
    expect(shell?.getAttribute('data-full-width')).toBe('false')
    expect(shell?.getAttribute('data-small-text')).toBe('true')
    expect(shell?.getAttribute('data-font')).toBe('mono')

    act(() => root.unmount())
  })
})
