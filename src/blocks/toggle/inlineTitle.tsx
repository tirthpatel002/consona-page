import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { Bold, Code, Italic, Link2, Strikethrough } from 'lucide-react'
import { isSafeUrl } from '../../editor/core'

export type InlineSegment =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'bold'; readonly text: string }
  | { readonly kind: 'italic'; readonly text: string }
  | { readonly kind: 'code'; readonly text: string }
  | { readonly kind: 'strike'; readonly text: string }
  | { readonly kind: 'link'; readonly text: string; readonly href: string }

const INLINE_TOKEN = /`([^`\n]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|\*([^*\n]+)\*/g

function isAllowedInlineLink(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed || !isSafeUrl(trimmed)) return false
  if (/^(?:javascript|vbscript|data):/i.test(trimmed)) return false
  return true
}

/** Parses lightweight inline formatting (`**bold**`, `*italic*`, `` `code` ``, `~~strike~~`, `[text](url)`). */
export function parseInlineRichText(source: string): InlineSegment[] {
  if (!source) return []
  const segments: InlineSegment[] = []
  let lastIndex = 0
  INLINE_TOKEN.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = INLINE_TOKEN.exec(source)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', text: source.slice(lastIndex, match.index) })
    }
    const [full, code, linkLabel, linkHref, bold, strike, italic] = match
    if (code !== undefined) {
      segments.push({ kind: 'code', text: code })
    } else if (linkLabel !== undefined && linkHref !== undefined) {
      if (isAllowedInlineLink(linkHref)) {
        segments.push({ kind: 'link', text: linkLabel, href: linkHref.trim() })
      } else {
        segments.push({ kind: 'text', text: linkLabel })
      }
    } else if (bold !== undefined) {
      segments.push({ kind: 'bold', text: bold })
    } else if (strike !== undefined) {
      segments.push({ kind: 'strike', text: strike })
    } else if (italic !== undefined) {
      segments.push({ kind: 'italic', text: italic })
    } else {
      segments.push({ kind: 'text', text: full })
    }
    lastIndex = match.index + full.length
  }
  if (lastIndex < source.length) {
    segments.push({ kind: 'text', text: source.slice(lastIndex) })
  }
  return segments
}

/** Returns plain text with inline markup stripped (for TOC labels, aria labels, and briefs). */
export function stripInlineFormatting(source: string): string {
  return parseInlineRichText(source)
    .map((seg) => seg.text)
    .join('')
}

/** Renders parsed inline segments strictly as React elements (never dangerouslySetInnerHTML). */
export function renderInlineRichText(source: string): ReactNode {
  const segments = parseInlineRichText(source)
  return segments.map((seg, index) => {
    switch (seg.kind) {
      case 'bold':
        return <strong key={index}>{seg.text}</strong>
      case 'italic':
        return <em key={index}>{seg.text}</em>
      case 'code':
        return (
          <code key={index} className="page-toggle-embed__code">
            {seg.text}
          </code>
        )
      case 'strike':
        return <s key={index}>{seg.text}</s>
      case 'link':
        return (
          <a
            key={index}
            className="page-toggle-embed__link"
            href={seg.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
          >
            {seg.text}
          </a>
        )
      case 'text':
        return <Fragment key={index}>{seg.text}</Fragment>
    }
  })
}

export interface RichToggleTitleProps {
  readonly value: string
  readonly editable: boolean
  readonly placeholder?: string
  readonly onCommit: (next: string) => boolean
}

/**
 * Rich inline title for toggle headings: displays bold/italic/code/strike/safe links when idle,
 * and opens an inline editor with quick formatting buttons & keyboard shortcuts when clicked.
 */
export function RichToggleTitle({ value, editable, placeholder = 'Toggle', onCommit }: RichToggleTitleProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [linkError, setLinkError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  const startEditing = () => {
    if (!editable) return
    setDraft(value)
    setLinkOpen(false)
    setLinkError(null)
    setEditing(true)
  }

  const commit = (raw: string) => {
    const next = raw.trim()
    setEditing(false)
    setLinkOpen(false)
    setLinkError(null)
    if (next !== value) onCommit(next)
  }

  const cancel = () => {
    setDraft(value)
    setEditing(false)
    setLinkOpen(false)
    setLinkError(null)
  }

  const wrapSelection = (before: string, after: string) => {
    const input = inputRef.current
    if (!input) {
      setDraft((prev) => `${prev}${before}text${after}`)
      return
    }
    const start = input.selectionStart ?? draft.length
    const end = input.selectionEnd ?? draft.length
    const selected = draft.slice(start, end) || 'text'
    const next = `${draft.slice(0, start)}${before}${selected}${after}${draft.slice(end)}`
    setDraft(next)
    queueMicrotask(() => {
      input.focus()
      input.setSelectionRange(start + before.length, start + before.length + selected.length)
    })
  }

  const applyLink = () => {
    const trimmed = linkUrl.trim()
    if (!isAllowedInlineLink(trimmed)) {
      setLinkError('Enter a valid http(s) or relative link.')
      return
    }
    const input = inputRef.current
    const start = input?.selectionStart ?? draft.length
    const end = input?.selectionEnd ?? draft.length
    const label = draft.slice(start, end) || 'link'
    const inserted = `[${label}](${trimmed})`
    const next = `${draft.slice(0, start)}${inserted}${draft.slice(end)}`
    setDraft(next)
    setLinkUrl('')
    setLinkOpen(false)
    setLinkError(null)
    queueMicrotask(() => inputRef.current?.focus())
  }

  if (!editable) {
    return value ? <span className="page-toggle-embed__title">{renderInlineRichText(value)}</span> : null
  }

  if (editing) {
    return (
      <div
        ref={shellRef}
        className="page-toggle-embed__title-editor"
        onBlur={(event) => {
          const nextTarget = event.relatedTarget as Node | null
          if (nextTarget && shellRef.current?.contains(nextTarget)) return
          commit(draft)
        }}
      >
        <input
          ref={inputRef}
          type="text"
          className="page-toggle-embed__title-input"
          aria-label="Toggle title"
          placeholder={placeholder}
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            event.stopPropagation()
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'b') {
              event.preventDefault()
              wrapSelection('**', '**')
              return
            }
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'i') {
              event.preventDefault()
              wrapSelection('*', '*')
              return
            }
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'e') {
              event.preventDefault()
              wrapSelection('`', '`')
              return
            }
            if (event.key === 'Escape') {
              event.preventDefault()
              cancel()
              return
            }
            if (event.key === 'Enter') {
              event.preventDefault()
              commit(draft)
            }
          }}
        />
        <div className="page-toggle-embed__format-bar" role="toolbar" aria-label="Toggle title formatting">
          <button
            type="button"
            aria-label="Bold"
            title="Bold (Ctrl+B)"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => wrapSelection('**', '**')}
          >
            <Bold size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Italic"
            title="Italic (Ctrl+I)"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => wrapSelection('*', '*')}
          >
            <Italic size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Inline code"
            title="Inline code (Ctrl+E)"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => wrapSelection('`', '`')}
          >
            <Code size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Strikethrough"
            title="Strikethrough"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => wrapSelection('~~', '~~')}
          >
            <Strikethrough size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Insert link"
            title="Insert link"
            aria-expanded={linkOpen}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setLinkOpen((prev) => !prev)
              setLinkError(null)
            }}
          >
            <Link2 size={13} aria-hidden="true" />
          </button>
        </div>
        {linkOpen ? (
          <div className="page-toggle-embed__link-row">
            <input
              type="url"
              className="page-toggle-embed__link-input"
              aria-label="Toggle link URL"
              placeholder="https://example.com"
              value={linkUrl}
              onChange={(event) => {
                setLinkUrl(event.currentTarget.value)
                setLinkError(null)
              }}
              onKeyDown={(event) => {
                event.stopPropagation()
                if (event.key === 'Enter') {
                  event.preventDefault()
                  applyLink()
                }
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setLinkOpen(false)
                }
              }}
            />
            <button type="button" className="page-toggle-embed__link-apply" onClick={applyLink}>
              Add
            </button>
            {linkError ? (
              <span className="page-toggle-embed__link-error" role="status">
                {linkError}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <span
      role="button"
      tabIndex={0}
      aria-label="Toggle title"
      className={`page-toggle-embed__title page-toggle-embed__title--interactive${value ? '' : ' is-empty'}`}
      onClick={startEditing}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          startEditing()
        }
      }}
    >
      {value ? renderInlineRichText(value) : <span className="page-toggle-embed__placeholder">{placeholder}</span>}
    </span>
  )
}
