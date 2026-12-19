// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMBED_LOAD_TIMEOUT_MS, EmbedBlock } from './EmbedBlock'
import {
  clampEmbedHeight,
  EMBED_MAX_HEIGHT,
  EMBED_MIN_HEIGHT,
  embedSchema,
  isEmbeddableUrl,
  resolveEmbedUrl,
  transformProviderUrl,
} from './model'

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
    expect(frame?.getAttribute('sandbox')).not.toContain('allow-same-origin')
    expect(frame?.getAttribute('sandbox')).not.toContain('allow-top-navigation')
    expect(frame?.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(el.querySelector<HTMLAnchorElement>('.page-embed__link')?.href).toBe('https://example.com/report')
    act(() => {
      el.querySelector<HTMLButtonElement>('[aria-label="Remove embed"]')?.click()
    })
    expect(stored).toBe('')
    unmount()
  })

  it('rejects javascript:, data:, and same-origin urls in schema and at render time', () => {
    expect(embedSchema.safeParse({ url: '' }).success).toBe(true)
    expect(embedSchema.safeParse({ url: 'https://example.com/a' }).success).toBe(true)
    expect(embedSchema.safeParse({ url: 'javascript:alert(1)' }).success).toBe(false)
    expect(embedSchema.safeParse({ url: 'data:text/html,<script>alert(1)</script>' }).success).toBe(false)

    const bad = show('javascript:alert(1)')
    expect(bad.el.querySelector('iframe')).toBeNull()
    expect(bad.el.querySelector('a')).toBeNull()
    bad.unmount()

    const sameOrigin = show(`${window.location.origin}/secret`)
    expect(sameOrigin.el.querySelector('iframe')).toBeNull()
    sameOrigin.unmount()
  })

  it('resets refused state cleanly when the url prop changes', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<EmbedBlock url="https://a.example/one" editable onChange={() => {}} />))
    act(() => {
      el.querySelector('iframe')?.dispatchEvent(new Event('error'))
    })
    expect(el.querySelector('.page-embed')?.getAttribute('data-refused')).toBe('true')
    act(() => root.render(<EmbedBlock url="https://b.example/two" editable onChange={() => {}} />))
    expect(el.querySelector('.page-embed')?.getAttribute('data-refused')).toBeNull()
    act(() => root.unmount())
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

describe('an embed that has not been asked for yet', () => {
  it('is not called failed while it is still below the fold', () => {
    vi.useFakeTimers()
    const observers: { fire: (isIntersecting: boolean) => void }[] = []
    class FakeObserver {
      private readonly cb: IntersectionObserverCallback
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb
        observers.push({
          fire: (isIntersecting: boolean) =>
            this.cb([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver),
        })
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return []
      }
    }
    const original = (globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver
    ;(globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeObserver
    const { el, unmount } = show('https://player.vimeo.com/video/76979871')
    const stalled = () => el.querySelector('.page-embed__frame')?.hasAttribute('data-stalled')
    // Nothing has asked the browser for the frame, so no amount of waiting makes it a failure.
    act(() => {
      vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS * 3)
    })
    expect(stalled()).toBe(false)
    // Scrolling it in starts the clock; only then can it time out.
    act(() => {
      observers.at(-1)?.fire(true)
    })
    act(() => {
      vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS + 10)
    })
    expect(stalled()).toBe(true)
    ;(globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = original
    unmount()
    vi.useRealTimers()
  })
})

describe('embed provider URL transforms and vertical drag-resize', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ', 'youtube', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['https://vimeo.com/76979871', 'vimeo', 'https://player.vimeo.com/video/76979871'],
    [
      'https://www.figma.com/design/abc123/Design-System',
      'figma',
      'https://www.figma.com/embed?embed_host=share&url=https%3A%2F%2Fwww.figma.com%2Fdesign%2Fabc123%2FDesign-System',
    ],
    [
      'https://www.loom.com/share/1234567890abcdef1234567890abcdef',
      'loom',
      'https://www.loom.com/embed/1234567890abcdef1234567890abcdef',
    ],
    [
      'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUv/edit',
      'google-docs',
      'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUv/preview',
    ],
    [
      'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUv/edit#gid=0',
      'google-sheets',
      'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUv/preview',
    ],
    [
      'https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOpQrStUv/edit',
      'google-slides',
      'https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOpQrStUv/embed',
    ],
    ['https://miro.com/app/board/uXjVNP12345=/', 'miro', 'https://miro.com/app/live-embed/uXjVNP12345%3D/'],
    [
      'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
      'spotify',
      'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT',
    ],
    ['https://codepen.io/team/pen/PNaGbb', 'codepen', 'https://codepen.io/team/embed/PNaGbb?default-tab=result'],
    [
      'https://excalidraw.com/#room=abc123,key456',
      'excalidraw',
      'https://excalidraw.com/?embed=true#room=abc123,key456',
    ],
  ])('transforms %s into safe %s embed URL', (input, expectedProvider, expectedUrl) => {
    const resolved = resolveEmbedUrl(input)
    expect(resolved.provider).toBe(expectedProvider)
    expect(resolved.embedUrl).toBe(expectedUrl)
  })

  it('refuses non-https provider transforms and keeps sandbox without allow-same-origin', () => {
    expect(transformProviderUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(transformProviderUrl('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull()

    const { el, unmount } = show('https://youtu.be/dQw4w9WgXcQ')
    const iframe = el.querySelector<HTMLIFrameElement>('iframe')
    expect(iframe?.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(iframe?.getAttribute('sandbox')).not.toContain('allow-same-origin')
    expect(el.querySelector<HTMLAnchorElement>('.page-embed__link')?.href).toBe('https://youtu.be/dQw4w9WgXcQ')
    unmount()
  })

  it('resizes vertically with the bottom handle and clamps height to 200..900px', () => {
    expect(clampEmbedHeight(50)).toBe(EMBED_MIN_HEIGHT)
    expect(clampEmbedHeight(1500)).toBe(EMBED_MAX_HEIGHT)
    expect(embedSchema.safeParse({ url: 'https://example.com', height: 450 }).success).toBe(true)
    expect(embedSchema.safeParse({ url: 'https://example.com', height: 100 }).success).toBe(false)
    expect(embedSchema.safeParse({ url: 'https://example.com', height: 1200 }).success).toBe(false)

    const onResize = vi.fn()
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() =>
      root.render(
        <EmbedBlock url="https://example.com/a" height={360} editable onChange={() => {}} onResize={onResize} />,
      ),
    )

    const frame = el.querySelector<HTMLElement>('.page-embed__frame')
    expect(frame?.style.height).toBe('360px')

    const handle = el.querySelector<HTMLElement>('[aria-label="Resize embed height"]')
    expect(handle).not.toBeNull()

    // Pointer drag resize downwards by +140px -> commits 500px.
    act(() => {
      handle?.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientY: 100, bubbles: true }))
    })
    act(() => {
      window.dispatchEvent(new MouseEvent('pointermove', { clientY: 240 }))
    })
    act(() => {
      window.dispatchEvent(new MouseEvent('pointerup', { clientY: 240 }))
    })
    expect(onResize).toHaveBeenCalledWith(500)

    // Keyboard resize down clamps cleanly.
    act(() => {
      handle?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(onResize).toHaveBeenLastCalledWith(380)

    act(() => root.unmount())
  })
})
