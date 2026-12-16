import { useState } from 'react'
import { ExternalLink, Link2, X } from 'lucide-react'
import { isEmbeddableUrl } from './model'
import './embed.css'

export interface EmbedBlockProps {
  readonly url: string
  readonly editable: boolean
  readonly onChange: (url: string) => void
}

/**
 * An embed shows a page's own content in place. A site that refuses to be framed
 * leaves the address visible, so the block never becomes a dead rectangle.
 */
export function EmbedBlock({ url, editable, onChange }: EmbedBlockProps) {
  const [draft, setDraft] = useState('')
  const [refused, setRefused] = useState(false)

  if (!url) {
    return (
      <form
        className="page-embed__form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!isEmbeddableUrl(draft)) {
            setRefused(true)
            return
          }
          setRefused(false)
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
            setRefused(false)
          }}
        />
        <button type="submit" className="page-embed__submit" disabled={!editable}>
          Embed
        </button>
        {refused ? (
          <span className="page-embed__error" role="status">
            That is not a web address.
          </span>
        ) : null}
      </form>
    )
  }

  return (
    <div className="page-embed" data-refused={refused || undefined}>
      <div className="page-embed__frame">
        <iframe
          className="page-embed__iframe"
          src={url}
          title={url}
          tabIndex={-1}
          loading="lazy"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-presentation"
          onError={() => setRefused(true)}
        />
      </div>
      <div className="page-embed__bar">
        <a className="page-embed__link" href={url} target="_blank" rel="noreferrer noopener">
          <ExternalLink size={14} />
          <span>{url.replace(/^https?:\/\//, '')}</span>
        </a>
        {editable ? (
          <button
            type="button"
            className="page-embed__remove"
            aria-label="Remove embed"
            onClick={() => onChange('')}
          >
            <X size={14} />
          </button>
        ) : null}
      </div>
      {refused ? (
        <p className="page-embed__error" role="status">
          This site refused to load here. The link above still works.
        </p>
      ) : null}
    </div>
  )
}
