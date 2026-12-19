import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Link2, X } from 'lucide-react'
import { isEmbeddableUrl } from './model'
import './embed.css'

export interface EmbedBlockProps {
  readonly url: string
  readonly editable: boolean
  readonly onChange: (url: string) => void
}

/**
 * An iframe that has not loaded this long after it was asked for is treated as one that will not:
 * the frame is replaced by its link. The clock starts when the frame scrolls into view, not when the block
 * mounts - a lazy frame below the fold has not been asked for yet, and timing it from mount reports every
 * embed further down the page as failed on a working connection.
 */
export const EMBED_LOAD_TIMEOUT_MS = 8000

const isSameOrigin = (value: string): boolean => {
  if (typeof window === 'undefined' || !window.location?.origin || window.location.origin === 'null') return false
  try {
    return new URL(value.trim()).origin === window.location.origin
  } catch {
    return true
  }
}

const isSafeFrameUrl = (value: string): boolean => isEmbeddableUrl(value) && !isSameOrigin(value)

function EmbedFrame({ url, editable, onChange }: EmbedBlockProps) {
  const [refused, setRefused] = useState(false)
  const [frame, setFrame] = useState<'loading' | 'loaded' | 'stalled'>('loading')
  const [asked, setAsked] = useState(() => typeof IntersectionObserver === 'undefined')
  const frameRef = useRef<HTMLDivElement | null>(null)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)

  useEffect(() => {
    const iframe = iframeRef.current
    if (!iframe) return
    const handleError = () => setRefused(true)
    iframe.addEventListener('error', handleError)
    return () => iframe.removeEventListener('error', handleError)
  }, [])

  // A frame is asked for when it is near enough the viewport to be fetched, which is what lazy loading waits for.
  useEffect(() => {
    if (asked) return
    const node = frameRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setAsked(true)
      },
      { rootMargin: '200px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [asked])

  useEffect(() => {
    if (!asked) return
    const timer = setTimeout(() => {
      setFrame((current) => (current === 'loaded' ? current : 'stalled'))
    }, EMBED_LOAD_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [asked])

  return (
    <div className="page-embed" data-refused={refused || undefined}>
      <div className="page-embed__frame" ref={frameRef} data-stalled={frame === 'stalled' || undefined}>
        <iframe
          ref={iframeRef}
          className="page-embed__iframe"
          src={url}
          title={url}
          tabIndex={-1}
          loading="lazy"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-popups allow-forms allow-presentation"
          onLoad={() => setFrame('loaded')}
          onError={() => setRefused(true)}
        />
      </div>
      <div className="page-embed__bar">
        <a className="page-embed__link" href={url} target="_blank" rel="noreferrer noopener">
          <ExternalLink size={14} />
          <span>{url.replace(/^https?:\/\//, '')}</span>
        </a>
        {editable ? (
          <button type="button" className="page-embed__remove" aria-label="Remove embed" onClick={() => onChange('')}>
            <X size={14} />
          </button>
        ) : null}
      </div>
      {refused ? (
        <p className="page-embed__error" role="status">
          This site refused to load here. The link above still works.
        </p>
      ) : frame === 'stalled' ? (
        <p className="page-embed__error" role="status">
          This embed did not load here. The link above still works.
        </p>
      ) : null}
    </div>
  )
}

/**
 * An embed shows a page's own content in place. A site that refuses to be framed
 * leaves the address visible, so the block never becomes a dead rectangle. A frame that never loads, which is
 * what an offline reader or a dead host gives, collapses to the same link instead of an empty grey rectangle.
 */
export function EmbedBlock({ url, editable, onChange }: EmbedBlockProps) {
  const [draft, setDraft] = useState('')
  const [formRefused, setFormRefused] = useState(false)

  if (!url) {
    // The form is how a block gets its address. With nothing to show and nobody editing, draw nothing.
    if (!editable) return null
    return (
      <form
        className="page-embed__form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!isSafeFrameUrl(draft)) {
            setFormRefused(true)
            return
          }
          setFormRefused(false)
          onChange(draft.trim())
        }}
      >
        <span className="page-embed__icon" aria-hidden="true">
          <Link2 size={16} />
        </span>
        <input
          className="page-embed__input"
          aria-label="Embed URL"
          placeholder="Paste a link to embed"
          value={draft}
          readOnly={!editable}
          onChange={(event) => {
            setDraft(event.currentTarget.value)
            setFormRefused(false)
          }}
        />
        <button type="submit" className="page-embed__submit" disabled={!editable}>
          Embed
        </button>
        {formRefused ? (
          <span className="page-embed__error" role="status">
            That is not a web address.
          </span>
        ) : null}
      </form>
    )
  }

  if (!isSafeFrameUrl(url)) {
    return (
      <div className="page-embed" data-refused="true">
        <div className="page-embed__bar">
          <p className="page-embed__error" role="status">
            This address cannot be embedded here.
          </p>
          {editable ? (
            <button type="button" className="page-embed__remove" aria-label="Remove embed" onClick={() => onChange('')}>
              <X size={14} />
            </button>
          ) : null}
        </div>
      </div>
    )
  }

  return <EmbedFrame key={url} url={url} editable={editable} onChange={onChange} />
}
