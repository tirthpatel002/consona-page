// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTestEditor } from '../../editor/core'
import { textPlugin } from '../text'
import { createMediaPlugin } from './index'

afterEach(() => {
  vi.restoreAllMocks()
})

const make = (content: object) => createTestEditor({ plugins: [textPlugin(), createMediaPlugin({})], content })

describe('upgraded video and audio media player controls', () => {
  it('wires skip buttons, mute/volume controls, speed 0.5x..2x, fullscreen, and keyboard shortcuts on video', () => {
    const { editor, destroy } = make({
      type: 'doc',
      content: [{ type: 'media', attrs: { kind: 'video', src: '/example/cutover-clip.mp4' } }],
    })
    const shell = editor.view.dom.querySelector<HTMLElement>('.page-media__video')
    const video = shell?.querySelector<HTMLVideoElement>('video')
    const muteBtn = shell?.querySelector<HTMLButtonElement>('.page-media__mute')
    const volSlider = shell?.querySelector<HTMLInputElement>('.page-media__volume')
    const skipFwd = shell?.querySelector<HTMLButtonElement>('.page-media__skip[data-skip="10"]')
    const fsBtn = shell?.querySelector<HTMLButtonElement>('.page-media__fullscreen')
    const speedHalf = shell?.querySelector<HTMLButtonElement>('[data-action="speed"][data-rate="0.5"]')
    expect(shell).toBeTruthy()
    expect(video).toBeTruthy()
    expect(muteBtn).toBeTruthy()
    expect(volSlider).toBeTruthy()
    expect(skipFwd).toBeTruthy()
    expect(fsBtn).toBeTruthy()
    expect(speedHalf).toBeTruthy()

    if (!video || !shell || !muteBtn || !volSlider || !skipFwd || !fsBtn) throw new Error('missing video controls')
    Object.defineProperty(video, 'duration', { value: 60, configurable: true })
    const playSpy = vi.spyOn(video, 'play').mockResolvedValue(undefined)
    const pauseSpy = vi.spyOn(video, 'pause').mockImplementation(() => undefined)
    const reqFs = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(shell, 'requestFullscreen', { value: reqFs, configurable: true })

    // Clicking the video toggles play/pause.
    video.click()
    expect(playSpy).toHaveBeenCalledTimes(1)

    // Mute toggle updates aria-label and muted state.
    muteBtn.click()
    expect(video.muted).toBe(true)
    expect(muteBtn.getAttribute('aria-label')).toBe('Unmute')
    muteBtn.click()
    expect(video.muted).toBe(false)
    expect(muteBtn.getAttribute('aria-label')).toBe('Mute')

    // Volume slider updates media volume.
    volSlider.value = '0.4'
    volSlider.dispatchEvent(new Event('input', { bubbles: true }))
    expect(video.volume).toBeCloseTo(0.4, 2)

    // Skip +10s advances currentTime.
    skipFwd.click()
    expect(video.currentTime).toBe(10)

    // Fullscreen button triggers requestFullscreen.
    fsBtn.click()
    expect(reqFs).toHaveBeenCalledTimes(1)

    // Keyboard shortcuts: ArrowRight +5s, m toggles mute, f toggles fullscreen.
    shell.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(video.currentTime).toBe(15)
    shell.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }))
    expect(video.muted).toBe(true)
    shell.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }))
    expect(reqFs).toHaveBeenCalledTimes(2)
    void pauseSpy
    destroy()
  })

  it('wires volume, mute, skip, and buffered seek wrapper on audio player', () => {
    const { editor, destroy } = make({
      type: 'doc',
      content: [{ type: 'media', attrs: { kind: 'audio', src: '/example/vendor-call.mp3' } }],
    })
    const shell = editor.view.dom.querySelector<HTMLElement>('.page-media__audio')
    expect(shell?.querySelector('.page-media__seek-wrap .page-media__buffered')).toBeTruthy()
    expect(shell?.querySelector('.page-media__mute')).toBeTruthy()
    expect(shell?.querySelector('.page-media__volume')).toBeTruthy()
    expect(shell?.querySelectorAll('.page-media__skip')).toHaveLength(2)
    destroy()
  })
})

describe('bookmark og:image thumbnail and inline PDF preview', () => {
  it('renders a proxied og:image cover on bookmarks and hides it gracefully on load error', () => {
    const { editor, destroy } = make({
      type: 'doc',
      content: [
        {
          type: 'media',
          attrs: {
            kind: 'bookmark',
            src: 'https://example.com/article',
            name: 'Migration Notes',
            description: 'Cutover design details',
            image: 'https://example.com/og.png',
          },
        },
      ],
    })
    const cover = editor.view.dom.querySelector<HTMLElement>('.page-media__bookmark-cover')
    const img = cover?.querySelector<HTMLImageElement>('img.page-media__bookmark-image')
    expect(cover).toBeTruthy()
    expect(img?.getAttribute('src')).toBe(
      '/api/link-preview/image?url=' + encodeURIComponent('https://example.com/og.png'),
    )

    // Image load error hides cover without marking the media frame broken.
    img?.dispatchEvent(new Event('error'))
    expect(cover?.hasAttribute('data-failed')).toBe(true)
    expect(editor.view.dom.querySelector('.page-media__frame')?.hasAttribute('data-broken')).toBe(false)
    destroy()
  })

  it('omits unsafe bookmark cover URLs', () => {
    const { editor, destroy } = make({
      type: 'doc',
      content: [
        {
          type: 'media',
          attrs: {
            kind: 'bookmark',
            src: 'https://example.com/article',
            image: 'javascript:alert(1)',
          },
        },
      ],
    })
    expect(editor.view.dom.querySelector('.page-media__bookmark-cover')).toBeNull()
    destroy()
  })

  it('toggles an inline sandboxed PDF preview iframe on PDF file blocks and omits it on non-PDF files', () => {
    const { editor, destroy } = make({
      type: 'doc',
      content: [
        { type: 'media', attrs: { kind: 'file', src: '/example/cutover-runbook.pdf', name: 'cutover-runbook.pdf' } },
        { type: 'media', attrs: { kind: 'file', src: 'https://example.com/notes.txt', name: 'notes.txt' } },
      ],
    })
    const toggles = [...editor.view.dom.querySelectorAll<HTMLButtonElement>('.page-media__pdf-toggle')]
    expect(toggles).toHaveLength(1)
    const toggle = toggles[0]
    expect(toggle?.getAttribute('aria-expanded')).toBe('false')
    expect(editor.view.dom.querySelector('.page-media__pdf-frame')).toBeNull()

    toggle?.click()
    const iframe = editor.view.dom.querySelector<HTMLIFrameElement>('iframe.page-media__pdf-frame')
    expect(toggle?.getAttribute('aria-expanded')).toBe('true')
    expect(iframe).toBeTruthy()
    expect(iframe?.getAttribute('src')).toBe('/example/cutover-runbook.pdf')
    expect(iframe?.getAttribute('sandbox')).toContain('allow-same-origin')

    toggle?.click()
    expect(toggle?.getAttribute('aria-expanded')).toBe('false')
    expect(editor.view.dom.querySelector('.page-media__pdf-frame')).toBeNull()
    destroy()
  })
})
