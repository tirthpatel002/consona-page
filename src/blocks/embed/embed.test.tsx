// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMBED_LOAD_TIMEOUT_MS, EmbedBlock } from './EmbedBlock'
import { isEmbeddableUrl } from './model'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ''
})

function show(url: string, onChange: (next: string) => void = () => {}) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<EmbedBlock url={url} editable onChange={onChange} />))
  return { el, unmount: () => act(() => root.unmount()) }
}

const type = (input: HTMLInputElement | null, text: string) => {
  act(() => {
    if (!input) return
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('an embed block', () => {
  it('accepts web addresses and refuses anything else', () => {
    expect(isEmbeddableUrl('https://example.com/a')).toBe(true)
    expect(isEmbeddableUrl('http://example.com')).toBe(true)
    expect(isEmbeddableUrl('javascript:alert(1)')).toBe(false)
    expect(isEmbeddableUrl('not a url')).toBe(false)
    expect(isEmbeddableUrl('')).toBe(false)
  })

  it('asks for a link, then stores the address that was pasted', () => {
    let stored = ''
    const { el, unmount } = show('', (next) => {
      stored = next
    })
    const input = el.querySelector<HTMLInputElement>('[aria-label="Embed URL"]')
    expect(input?.placeholder).toBe('Paste a link to embed')
    type(input, 'https://example.com/report')
    act(() => {
      el.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(stored).toBe('https://example.com/report')
    unmount()
  })

  it('refuses a non-address without storing it', () => {
    let stored = ''
    const { el, unmount } = show('', (next) => {
      stored = next
    })
    type(el.querySelector<HTMLInputElement>('[aria-label="Embed URL"]'), 'javascript:alert(1)')
    act(() => {
      el.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(stored).toBe('')
    expect(el.textContent).toContain('That is not a web address.')
    unmount()
  })

  it('frames the address in a sandbox, keeps the link, and can be removed', () => {
    let stored = 'https://example.com/report'
    const { el, unmount } = show('https://example.com/report', (next) => {
      stored = next
    })
    const frame = el.querySelector<HTMLIFrameElement>('iframe')
    expect(frame?.getAttribute('src')).toBe('https://example.com/report')
    expect(frame?.getAttribute('sandbox')).toContain('allow-scripts')
    expect(frame?.getAttribute('sandbox')).not.toContain('allow-top-navigation')
    expect(frame?.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(el.querySelector<HTMLAnchorElement>('.page-embed__link')?.href).toBe('https://example.com/report')
    act(() => {
      el.querySelector<HTMLButtonElement>('[aria-label="Remove embed"]')?.click()
    })
    expect(stored).toBe('')
    unmount()
  })
})

describe('an embed that never loads', () => {
  it('collapses its empty frame to the link and a line of text', () => {
    vi.useFakeTimers()
    const { el, unmount } = show('https://player.vimeo.com/video/76979871')
    const frame = () => el.querySelector('.page-embed__frame')
    expect(frame()?.hasAttribute('data-stalled')).toBe(false)
    act(() => {
      vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS + 10)
    })
    expect(frame()?.hasAttribute('data-stalled')).toBe(true)
    expect(el.querySelector('.page-embed__error')?.textContent).toContain('did not load')
    // The address is still there to click.
    expect(el.querySelector('.page-embed__link')?.getAttribute('href')).toBe('https://player.vimeo.com/video/76979871')
    unmount()
    vi.useRealTimers()
  })

  it('keeps the frame when the page does load, even after the timeout has passed', () => {
    vi.useFakeTimers()
    const { el, unmount } = show('https://example.com/a')
    act(() => {
      el.querySelector('iframe')?.dispatchEvent(new Event('load'))
    })
    act(() => {
      vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS + 10)
    })
    expect(el.querySelector('.page-embed__frame')?.hasAttribute('data-stalled')).toBe(false)
    expect(el.querySelector('.page-embed__error')).toBeNull()
    unmount()
    vi.useRealTimers()
  })
})
