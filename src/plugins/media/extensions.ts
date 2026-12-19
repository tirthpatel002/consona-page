import { mergeAttributes, Node } from '@tiptap/core'
import { DOMSerializer } from '@tiptap/pm/model'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { audioFrameSpec, videoFrameSpec, wireMediaPlayers } from './audioPlayer'
import { acquireBlobUrl, isBlobRef, releaseBlobUrl } from './host'
import {
  asFocus,
  asKind,
  asShape,
  asZoom,
  embedOriginal,
  formatBytes,
  isSafeLink,
  isSafeMediaSrc,
  type MediaKind,
} from './sources'
import { proxyImage } from './linkPreviewClient'

/** Frame shape that requires a rebuild (would remount audio/video if replaced casually). */
const frameKey = (node: ProseMirrorNode) => {
  const kind = asKind(node.attrs.kind)
  const alt = typeof node.attrs.alt === 'string' ? node.attrs.alt : ''
  const link = isSafeLink(node.attrs.link) ? String(node.attrs.link) : ''
  const image = kind === 'bookmark' && isSafeMediaSrc('image', node.attrs.image) ? String(node.attrs.image).trim() : ''
  const pdf = kind === 'file' && isPdfMedia(node.attrs.name, node.attrs.src, node.attrs.mimeType) ? 'pdf' : ''
  return [
    kind,
    kind === 'image' && alt ? 'alt' : '',
    kind === 'image' && link ? 'link' : '',
    image,
    pdf,
    kind !== 'audio' && kind !== 'file' ? 'resize' : '',
  ].join('|')
}

const isPdfMedia = (name: unknown, src: unknown, mimeType: unknown): boolean => {
  const mime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : ''
  if (mime === 'application/pdf') return true
  const n = typeof name === 'string' ? name.trim() : ''
  const s = typeof src === 'string' ? src.trim() : ''
  if (/\.pdf(?:$|[?#])/i.test(n) || /\.pdf(?:$|[?#])/i.test(s)) return true
  return /^data:application\/pdf(?:;|,)/i.test(s)
}

const bookmarkImageSrc = (image: string): string => (/^https?:\/\//i.test(image) ? proxyImage(image) : image)

export type { MediaKind } from './sources'
export type MediaAlign = 'left' | 'center' | 'right'

export const MEDIA_NODE = 'media'
export const MEDIA_TOOLBAR_SLOT = 'data-media-toolbar-slot'
const ALIGNS: readonly MediaAlign[] = ['left', 'center', 'right']

export const asAlign = (value: unknown): MediaAlign => ALIGNS.find((a) => a === value) ?? 'center'
const asText = (value: unknown, max = 500): string => (typeof value === 'string' ? value.slice(0, max) : '')
const asSize = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : null

const num = (el: Element, name: string): number | null => {
  const value = Number(el.getAttribute(name))
  return el.hasAttribute(name) && Number.isFinite(value) ? value : null
}

/** The element inside a parsed figure that carries the source for this kind. */
function sourceOf(el: Element, kind: MediaKind): string {
  if (kind === 'embed') return el.getAttribute('data-src') ?? ''
  if (kind === 'bookmark') return el.querySelector('a.page-media__bookmark')?.getAttribute('href') ?? ''
  if (kind === 'file') return el.querySelector('a[download], a[href]')?.getAttribute('href') ?? ''
  return el.querySelector(kind === 'image' ? 'img' : kind)?.getAttribute('src') ?? ''
}

const extOf = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? 'file').toUpperCase()

/**
 * Image, video, audio, file or embedded video with an editable caption. `width` is in px (null = natural,
 * capped to the page width); `full` fills the available width. Every source is checked against the
 * allowlist for its kind when parsed and again when rendered.
 */
export const Media = Node.create({
  name: MEDIA_NODE,
  group: 'block',
  content: 'inline*',
  isolating: true,
  defining: true,
  draggable: false,
  // The media bar is this block's toolbar; the text bubble must not appear over it (see core BubbleToolbar).
  extendNodeSchema: (extension) => ({ bubbleless: extension.name === MEDIA_NODE }),
  addAttributes() {
    const attr = (_name: string, fallback: unknown, parse: (el: HTMLElement) => unknown) => ({
      default: fallback,
      parseHTML: parse,
      rendered: false,
    })
    return {
      kind: attr('kind', 'image', (el) => asKind(el.getAttribute('data-kind'))),
      src: attr('src', '', (el) => {
        const kind = asKind(el.getAttribute('data-kind'))
        const src = sourceOf(el, kind)
        return isSafeMediaSrc(kind, src) ? src : ''
      }),
      width: attr('width', null, (el) => Number(el.getAttribute('data-width')) || null),
      align: attr('align', 'center', (el) => asAlign(el.getAttribute('data-align'))),
      alt: attr('alt', '', (el) => asText(el.getAttribute('data-alt'), 300)),
      showCaption: attr('showCaption', true, (el) => el.getAttribute('data-caption') !== 'off'),
      link: attr('link', '', (el) => {
        const href = el.getAttribute('data-link') ?? ''
        return isSafeLink(href) ? href : ''
      }),
      shape: attr('shape', 'none', (el) => asShape(el.getAttribute('data-shape'))),
      zoom: attr('zoom', 1, (el) => asZoom(num(el, 'data-zoom'))),
      focusX: attr('focusX', 50, (el) => asFocus(num(el, 'data-focus-x'))),
      focusY: attr('focusY', 50, (el) => asFocus(num(el, 'data-focus-y'))),
      full: attr('full', false, (el) => el.getAttribute('data-full') === 'true'),
      blob: attr('blob', '', (el) => {
        const ref = el.getAttribute('data-blob') ?? ''
        return isBlobRef(ref) && asKind(el.getAttribute('data-kind')) !== 'embed' ? ref : ''
      }),
      name: attr('name', '', (el) => asText(el.getAttribute('data-name'), 200)),
      // What the server read from a bookmarked page; empty means the card shows the domain alone.
      description: attr('description', '', (el) => asText(el.getAttribute('data-description'), 300)),
      icon: attr('icon', '', (el) => asText(el.getAttribute('data-icon'), 500)),
      image: attr('image', '', (el) => asText(el.getAttribute('data-image'), 500)),
      mimeType: attr('mimeType', '', (el) => asText(el.getAttribute('data-mime-type'), 120)),
      size: attr('size', null, (el) => asSize(num(el, 'data-size'))),
    }
  },
  parseHTML() {
    return [{ tag: 'figure[data-type="media"]', contentElement: 'figcaption' }]
  },
  // A node view so the React toolbar portal inside the slot is not treated as a document change, and so an
  // attribute change patches the block in place: the slot, the caption and the toolbar portal stay put.
  addNodeView() {
    return ({ node: initial, HTMLAttributes }) => {
      let current = initial
      const render = (node: typeof initial) => {
        const spec = this.type.spec.toDOM?.(node) ?? ['figure', HTMLAttributes, 0]
        return DOMSerializer.renderSpec(document, spec)
      }
      const { dom, contentDOM } = render(current)
      // A stored file shows through an object URL held only while this block exists (revoked on destroy).
      let heldRef = ''
      let heldUrl = ''
      const showHeld = () => {
        if (!heldUrl) return
        const media = (dom as HTMLElement).querySelector(
          'img:not(.page-media__bookmark-icon):not(.page-media__bookmark-image), video, audio',
        )
        if (media && media.getAttribute('src') !== heldUrl) media.setAttribute('src', heldUrl)
        const pdfFrame = (dom as HTMLElement).querySelector<HTMLIFrameElement>('.page-media__pdf-frame')
        if (pdfFrame && pdfFrame.getAttribute('src') !== heldUrl) pdfFrame.setAttribute('src', heldUrl)
      }
      const wirePdfToggle = () => {
        const toggle = (dom as HTMLElement).querySelector<HTMLButtonElement>('.page-media__pdf-toggle')
        const wrap = toggle?.closest<HTMLElement>('.page-media__file-wrap')
        if (!toggle || !wrap || toggle.dataset.wired === '1') return
        toggle.dataset.wired = '1'
        toggle.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          const existing = wrap.querySelector<HTMLIFrameElement>('.page-media__pdf-frame')
          if (existing) {
            existing.remove()
            toggle.setAttribute('aria-expanded', 'false')
            toggle.textContent = 'Preview'
            return
          }
          const rawSrc = isSafeMediaSrc('file', current.attrs.src) ? String(current.attrs.src).trim() : ''
          const previewSrc = heldUrl || rawSrc
          if (!previewSrc) return
          const iframe = document.createElement('iframe')
          iframe.className = 'page-media__pdf-frame'
          iframe.src = previewSrc
          iframe.title = asText(current.attrs.name, 200) || 'PDF preview'
          iframe.setAttribute('sandbox', 'allow-same-origin allow-scripts')
          iframe.setAttribute('loading', 'lazy')
          wrap.appendChild(iframe)
          toggle.setAttribute('aria-expanded', 'true')
          toggle.textContent = 'Hide preview'
        })
      }
      const syncBlob = (node: typeof initial) => {
        const ref = isBlobRef(node.attrs.blob) && !node.attrs.src ? node.attrs.blob : ''
        if (ref === heldRef) return showHeld()
        if (heldRef) releaseBlobUrl(heldRef)
        heldRef = ref
        heldUrl = ''
        if (!ref) return
        void acquireBlobUrl(ref).then((url) => {
          if (heldRef !== ref || !url) return
          heldUrl = url
          showHeld()
        })
      }
      syncBlob(current)
      wireMediaPlayers(dom)
      wirePdfToggle()
      // A picture or player that fails to load shows a visible notice instead of collapsing; the block, caption and ids stay.
      const mark = (event: Event, broken: boolean) => {
        const target = event.target
        if (!(target instanceof Element) || !target.matches('img, video, audio')) return
        if (target.classList.contains('page-media__bookmark-image')) {
          const cover = target.closest<HTMLElement>('.page-media__bookmark-cover')
          if (broken) cover?.setAttribute('data-failed', '')
          else cover?.removeAttribute('data-failed')
          return
        }
        // A bookmarked page's icon is decoration, not the block's media: if the proxied icon fails,
        // the picture is removed and the placeholder element left behind shows instead.
        if (target instanceof Element && target.closest('.page-media__bookmark-icon')) {
          // A failed icon is hidden, never removed: the placeholder beside it takes its place, and the
          // picture gets one more try, so a request cut short by a redraw does not lose the icon for good.
          if (broken) {
            const picture = target as HTMLImageElement
            window.setTimeout(() => {
              if (!picture.isConnected || !picture.complete || picture.naturalWidth > 0) return
              const src = picture.getAttribute('src') ?? ''
              if (!picture.dataset.retried && src) {
                picture.dataset.retried = '1'
                picture.src = `${src}${src.includes('?') ? '&' : '?'}retry=1`
                return
              }
              picture.dataset.failed = ''
            }, 400)
          }
          return
        }
        const frame = target.closest('.page-media__frame')
        if (broken) frame?.setAttribute('data-broken', '')
        else frame?.removeAttribute('data-broken')
      }
      dom.addEventListener('error', (event) => mark(event, true), true)
      dom.addEventListener(
        'load',
        (event) => {
          const target = event.target
          if (target instanceof HTMLImageElement && target.classList.contains('page-media__bookmark-icon')) {
            delete target.dataset.failed
          }
          if (target instanceof HTMLImageElement && target.classList.contains('page-media__bookmark-image')) {
            target.closest<HTMLElement>('.page-media__bookmark-cover')?.removeAttribute('data-failed')
          }
        },
        true,
      )
      // Listeners on the element itself too (a source that fails before the frame is attached, or is already known bad).
      const watch = () => {
        for (const el of (dom as HTMLElement).querySelectorAll<HTMLImageElement>(
          '.page-media__frame img:not(.page-media__bookmark-icon):not(.page-media__bookmark-image), .page-media__frame video, .page-media__frame audio',
        )) {
          const frame = el.closest('.page-media__frame')
          el.addEventListener('error', () => frame?.setAttribute('data-broken', ''), { once: true })
          if (
            el.localName === 'img' &&
            el.getAttribute('src') &&
            (el as HTMLImageElement).complete &&
            (el as HTMLImageElement).naturalWidth === 0
          ) {
            frame?.setAttribute('data-broken', '')
          }
        }
      }
      watch()
      const watchTimers = [setTimeout(watch, 300), setTimeout(watch, 1500)]
      dom.addEventListener('load', (event) => mark(event, false), true)
      dom.addEventListener('loadeddata', (event) => mark(event, false), true)
      const syncFigureAttrs = (fresh: HTMLElement) => {
        const figure = dom as HTMLElement
        const keep = [...figure.classList].filter((name) => name.startsWith('ProseMirror-'))
        for (const attr of [...figure.attributes]) figure.removeAttribute(attr.name)
        for (const attr of [...fresh.attributes]) figure.setAttribute(attr.name, attr.value)
        figure.classList.add(...keep)
      }
      const patchMedia = (next: typeof initial) => {
        const figure = dom as HTMLElement
        const media = figure.querySelector(
          'img:not(.page-media__bookmark-icon):not(.page-media__bookmark-image), video, audio',
        )
        const kind = asKind(next.attrs.kind)
        const src = isSafeMediaSrc(kind, next.attrs.src) ? String(next.attrs.src).trim() : ''
        // Blob-backed sources are applied by syncBlob; only patch explicit document src here.
        if (media && !heldRef) {
          if (src) {
            if (media.getAttribute('src') !== src) media.setAttribute('src', src)
          } else if (media.hasAttribute('src') && !heldUrl) media.removeAttribute('src')
        }
        if (media instanceof HTMLImageElement) {
          const alt = asText(next.attrs.alt, 300)
          if (media.getAttribute('alt') !== alt) media.setAttribute('alt', alt)
          const zoom = asZoom(next.attrs.zoom)
          const fx = asFocus(next.attrs.focusX)
          const fy = asFocus(next.attrs.focusY)
          media.style.setProperty('--media-zoom', String(zoom))
          media.style.setProperty('--media-x', `${String(fx)}%`)
          media.style.setProperty('--media-y', `${String(fy)}%`)
        }
        const altChip = figure.querySelector('.page-media__alt i')
        if (altChip) altChip.textContent = asText(next.attrs.alt, 300)
        const linkChip = figure.querySelector<HTMLAnchorElement>('.page-media__link')
        if (linkChip) {
          const link = isSafeLink(next.attrs.link) ? String(next.attrs.link).trim() : ''
          linkChip.href = link
          linkChip.title = link
          linkChip.textContent = link
            .replace(/^https?:\/\//i, '')
            .replace(/^mailto:/i, '')
            .slice(0, 40)
        }
      }
      return {
        dom,
        contentDOM,
        destroy: () => {
          for (const timer of watchTimers) clearTimeout(timer)
          if (heldRef) releaseBlobUrl(heldRef)
          heldRef = ''
        },
        update: (next) => {
          if (next.type !== current.type) return false
          const previous = current
          current = next
          const fresh = render(next).dom as HTMLElement
          syncFigureAttrs(fresh)
          const frame = (dom as HTMLElement).querySelector('.page-media__frame')
          const freshFrame = fresh.querySelector('.page-media__frame')
          // Rebuild the frame only when its structure changes. Replacing audio/video for caption or
          // align edits was pausing and reloading players whenever the edit bar opened or closed.
          if (frame && freshFrame && frameKey(previous) !== frameKey(next)) {
            const srcOf = (el: Element) => el.querySelector('img, video, audio')?.getAttribute('src') ?? ''
            if (frame.hasAttribute('data-broken') && srcOf(frame) === srcOf(freshFrame)) {
              freshFrame.setAttribute('data-broken', '')
            }
            frame.replaceWith(freshFrame)
            wireMediaPlayers(dom)
            wirePdfToggle()
            watch()
            setTimeout(watch, 300)
          } else {
            patchMedia(next)
            wirePdfToggle()
          }
          syncBlob(next)
          return true
        },
        ignoreMutation: (mutation) => {
          if (mutation.type === 'selection') return false
          // Only the caption is editable content. Everything else (frame, player, object URL swaps, the
          // toolbar slot) is drawn by this view, and ProseMirror must not read it back as a document change.
          if (contentDOM && contentDOM.contains(mutation.target)) return false
          return true
        },
        stopEvent: (event) => {
          return (
            event.target instanceof Element &&
            (event.target.closest(`[${MEDIA_TOOLBAR_SLOT}]`) !== null ||
              // Players, custom chrome, PDF preview controls, the link chip and the alt badge handle their own presses.
              (event.target.closest(
                'audio, video, iframe, a, .page-media__alt, .page-media__audio, .page-media__video, .page-media__video-ui, .page-media__pdf-toggle, .page-media__pdf-frame',
              ) !== null &&
                event.target.closest('figcaption') === null &&
                event.target.closest('.page-media__resize') === null))
          )
        },
      }
    }
  },
  renderHTML({ node }) {
    const kind = asKind(node.attrs.kind)
    const src = isSafeMediaSrc(kind, node.attrs.src) ? node.attrs.src.trim() : ''
    const width = typeof node.attrs.width === 'number' && node.attrs.width > 0 ? node.attrs.width : null
    const full = node.attrs.full === true
    const alt = asText(node.attrs.alt, 300)
    const link = isSafeLink(node.attrs.link) ? node.attrs.link.trim() : ''
    const name = asText(node.attrs.name, 200)
    const description = asText(node.attrs.description, 300)
    const icon = asText(node.attrs.icon, 500)
    const image = asText(node.attrs.image, 500)
    const mimeType = asText(node.attrs.mimeType, 120)
    const size = asSize(node.attrs.size)
    const shape = asShape(node.attrs.shape)
    const zoom = asZoom(node.attrs.zoom)
    const fx = asFocus(node.attrs.focusX)
    const fy = asFocus(node.attrs.focusY)
    const captionOn = node.attrs.showCaption !== false

    let frame: unknown[]
    // A stored file has no source here; the node view gives it an object URL while the block is on screen.
    const withSrc = <T extends Record<string, string>>(attrs: T) => (src ? { src, ...attrs } : attrs)
    if (kind === 'video') frame = videoFrameSpec(withSrc({}))
    else if (kind === 'audio') frame = audioFrameSpec(withSrc({}))
    else if (kind === 'embed') {
      frame = [
        'iframe',
        {
          src,
          title: alt || 'Embedded video',
          sandbox: 'allow-scripts allow-same-origin allow-presentation',
          allow: 'fullscreen; picture-in-picture',
          allowfullscreen: '',
          referrerpolicy: 'strict-origin-when-cross-origin',
          loading: 'lazy',
          tabindex: '0',
        },
      ]
    } else if (kind === 'bookmark') {
      let host = src
      try {
        host = new URL(src).hostname.replace(/^www\./, '')
      } catch {
        /* keep the raw address */
      }
      const safeCover = image && isSafeMediaSrc('image', image) ? image.trim() : ''
      frame = [
        'a',
        {
          class: `page-media__bookmark${safeCover ? ' has-cover' : ''}`,
          href: src,
          target: '_blank',
          rel: 'noopener noreferrer',
          title: src,
        },
        [
          'span',
          { class: 'page-media__bookmark-body' },
          // The icon slot always draws something: the site's letter when no favicon resolves, so a card never
          // shows an empty tile that reads as a failed load. The box keeps its size either way.
          [
            'span',
            { class: 'page-media__bookmark-icon page-media__bookmark-icon--none', 'aria-hidden': 'true' },
            (host.charAt(0) || '?').toUpperCase(),
          ],
          ...(icon
            ? [
                [
                  'img',
                  {
                    class: 'page-media__bookmark-icon',
                    src: proxyImage(icon),
                    alt: '',
                    decoding: 'async',
                    referrerpolicy: 'no-referrer',
                  },
                ],
              ]
            : []),
          [
            'span',
            { class: 'page-media__bookmark-text' },
            ['span', { class: 'page-media__bookmark-title' }, name || host],
            description
              ? ['span', { class: 'page-media__bookmark-desc' }, description]
              : ['span', { class: 'page-media__bookmark-url' }, src.replace(/^https?:\/\//i, '').slice(0, 80)],
          ],
        ],
        ...(safeCover
          ? [
              [
                'span',
                { class: 'page-media__bookmark-cover' },
                [
                  'img',
                  {
                    class: 'page-media__bookmark-image',
                    src: bookmarkImageSrc(safeCover),
                    alt: '',
                    loading: 'lazy',
                    decoding: 'async',
                    referrerpolicy: 'no-referrer',
                  },
                ],
              ],
            ]
          : []),
      ]
    } else if (kind === 'file') {
      const canPreviewPdf = isPdfMedia(name, src, mimeType) && (Boolean(src) || isBlobRef(node.attrs.blob))
      frame = [
        'div',
        { class: 'page-media__file-wrap' },
        [
          'div',
          { class: 'page-media__file', 'data-ext': extOf(name || src.split('?')[0]) },
          ['span', { class: 'page-media__file-type' }, extOf(name || src.split('?')[0])],
          ['span', { class: 'page-media__file-name' }, name || 'File'],
          ['span', { class: 'page-media__file-size' }, formatBytes(size)],
          ...(canPreviewPdf
            ? [['button', { type: 'button', class: 'page-media__pdf-toggle', 'aria-expanded': 'false' }, 'Preview']]
            : []),
        ],
      ]
    } else {
      frame = [
        'img',
        withSrc({
          alt,
          draggable: 'false',
          style: `--media-zoom: ${zoom}; --media-x: ${fx}%; --media-y: ${fy}%`,
        }),
      ]
    }

    const chips: unknown[] = []
    if (kind === 'image' && alt) {
      chips.push([
        'span',
        { class: 'page-media__alt', tabindex: '0', role: 'note', 'aria-label': `Alt text: ${alt}` },
        ['b', {}, 'ALT'],
        ['i', {}, alt],
      ])
    }
    if (kind === 'image' && link) {
      chips.push([
        'a',
        { class: 'page-media__link', href: link, target: '_blank', rel: 'noopener noreferrer', title: link },
        link
          .replace(/^https?:\/\//i, '')
          .replace(/^mailto:/i, '')
          .slice(0, 40),
      ])
    }

    const attrs: Record<string, string> = {
      'data-type': 'media',
      'data-kind': kind,
      'data-align': asAlign(node.attrs.align),
      'data-caption': captionOn ? 'on' : 'off',
      class: 'page-media',
    }
    if (width && !full) {
      attrs['data-width'] = String(width)
      attrs.style = `width: ${width}px`
    }
    if (full) attrs['data-full'] = 'true'
    if (alt) attrs['data-alt'] = alt
    if (link) attrs['data-link'] = link
    if (kind === 'image' && shape !== 'none') attrs['data-shape'] = shape
    if (kind === 'image' && zoom !== 1) attrs['data-zoom'] = String(zoom)
    if (kind === 'image' && fx !== 50) attrs['data-focus-x'] = String(fx)
    if (kind === 'image' && fy !== 50) attrs['data-focus-y'] = String(fy)
    if (kind === 'embed') attrs['data-src'] = src
    if (kind === 'embed') attrs['data-original'] = embedOriginal(src)
    if (name) attrs['data-name'] = name
    if (description) attrs['data-description'] = description
    if (icon) attrs['data-icon'] = icon
    if (image) attrs['data-image'] = image
    if (mimeType) attrs['data-mime-type'] = mimeType
    if (isBlobRef(node.attrs.blob) && !['embed', 'bookmark'].includes(kind)) attrs['data-blob'] = node.attrs.blob
    if (typeof node.attrs.commentThread === 'string' && node.attrs.commentThread) {
      attrs['data-comment-thread'] = node.attrs.commentThread
    }
    if (size !== null) attrs['data-size'] = String(size)

    const handle = (edge: 'left' | 'right') => [
      'span',
      {
        class: 'page-media__resize',
        'data-edge': edge,
        role: 'button',
        tabindex: '0',
        'aria-label': `Resize from the ${edge} edge (arrow keys change the width)`,
      },
    ]
    const resizable = kind !== 'audio' && kind !== 'file'
    return [
      'figure',
      mergeAttributes(attrs),
      ['div', { class: 'page-media__toolbar-slot', contenteditable: 'false', [MEDIA_TOOLBAR_SLOT]: '' }],
      [
        'div',
        { class: 'page-media__frame', contenteditable: 'false' },
        frame,
        ...chips,
        ...(resizable ? [handle('left'), handle('right')] : []),
      ],
      // A bookmark card carries its own title and address, so an empty caption line under it is a placeholder
      // for something the block does not have. Every other kind keeps its caption.
      ...(kind === 'bookmark' ? [] : [['figcaption', { class: 'page-media__caption' }, 0] as const]),
    ]
  },
})
