import type { JSONContent } from '@tiptap/core'
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Icon, isSafeMediaSource, isSafeUrl, lucideStrokeForSize } from '../src/editor/core'
import './presentation.css'

export interface PresentationSlide {
  readonly id: string
  readonly title: string
  readonly blocks: readonly JSONContent[]
  readonly isCover?: boolean
}

function plainText(node: JSONContent): string {
  if (node.type === 'text' && typeof node.text === 'string') return node.text
  if (node.type === 'mention') {
    const label = typeof node.attrs?.label === 'string' ? node.attrs.label : ''
    return label ? `@${label}` : ''
  }
  return (node.content ?? []).map(plainText).join('')
}

/**
 * Splits a page document into presentation slides at top-level H1/H2 headings or horizontal dividers.
 * Keeps the page title as a clean opening cover slide when present.
 */
export function extractSlides(doc: JSONContent, fallbackTitle = 'Presentation'): PresentationSlide[] {
  const nodes = doc.content ?? []
  const slides: { title: string; blocks: JSONContent[]; isCover?: boolean }[] = []
  let current: { title: string; blocks: JSONContent[]; isCover?: boolean } | null = null

  const pushCurrent = () => {
    if (!current) return
    if (current.title.trim() !== '' || current.blocks.length > 0) {
      slides.push(current)
    }
    current = null
  }

  for (const node of nodes) {
    if (node.type === 'pageTitle') {
      pushCurrent()
      current = { title: plainText(node).trim() || fallbackTitle, blocks: [], isCover: true }
      continue
    }
    if (node.type === 'heading' && (node.attrs?.level === 1 || node.attrs?.level === 2)) {
      pushCurrent()
      current = { title: plainText(node).trim() || 'Untitled slide', blocks: [] }
      continue
    }
    if (node.type === 'horizontalRule') {
      pushCurrent()
      current = { title: '', blocks: [] }
      continue
    }
    if (!current) {
      current = { title: slides.length === 0 ? fallbackTitle : '', blocks: [] }
    }
    current.blocks.push(node)
  }

  pushCurrent()

  if (slides.length === 0) {
    return [{ id: 'slide-1', title: fallbackTitle, blocks: [], isCover: true }]
  }

  return slides.map((slide, index) => ({
    id: `slide-${index + 1}`,
    title: slide.title,
    blocks: slide.blocks,
    ...(slide.isCover ? { isCover: true } : {}),
  }))
}

function renderInline(nodes: readonly JSONContent[] | undefined): ReactNode {
  if (!nodes || nodes.length === 0) return null
  return nodes.map((node, index) => {
    if (node.type === 'hardBreak') return <br key={index} />
    if (node.type === 'mention') {
      const label = typeof node.attrs?.label === 'string' ? node.attrs.label : ''
      return (
        <span key={index} className="app-presentation__chip">
          @{label}
        </span>
      )
    }
    if (node.type !== 'text') return <Fragment key={index}>{plainText(node)}</Fragment>
    let el: ReactNode = node.text ?? ''
    for (const mark of node.marks ?? []) {
      if (mark.type === 'bold') el = <strong>{el}</strong>
      else if (mark.type === 'italic') el = <em>{el}</em>
      else if (mark.type === 'code') el = <code>{el}</code>
      else if (mark.type === 'strike') el = <s>{el}</s>
      else if (mark.type === 'underline') el = <u>{el}</u>
      else if (mark.type === 'link') {
        const href = typeof mark.attrs?.href === 'string' ? mark.attrs.href : ''
        if (isSafeUrl(href)) {
          el = (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {el}
            </a>
          )
        }
      }
    }
    return <Fragment key={index}>{el}</Fragment>
  })
}

function renderBlock(node: JSONContent, key: number): ReactNode {
  switch (node.type) {
    case 'paragraph': {
      const content = renderInline(node.content)
      if (!content) return null
      return <p key={key}>{content}</p>
    }
    case 'heading': {
      const level = typeof node.attrs?.level === 'number' ? node.attrs.level : 3
      const content = renderInline(node.content)
      if (level <= 3) return <h3 key={key}>{content}</h3>
      return <h4 key={key}>{content}</h4>
    }
    case 'bulletList':
      return <ul key={key}>{(node.content ?? []).map((item, i) => renderBlock(item, i))}</ul>
    case 'orderedList':
      return <ol key={key}>{(node.content ?? []).map((item, i) => renderBlock(item, i))}</ol>
    case 'taskList':
      return (
        <ul key={key} className="app-presentation__tasks">
          {(node.content ?? []).map((item, i) => renderBlock(item, i))}
        </ul>
      )
    case 'listItem':
    case 'taskItem': {
      const checked = node.type === 'taskItem' ? Boolean(node.attrs?.checked) : undefined
      return (
        <li key={key}>
          {checked !== undefined && (
            <span className="app-presentation__check" aria-hidden="true">
              {checked ? '☑' : '☐'}
            </span>
          )}
          <span>{(node.content ?? []).map((child, i) => renderBlock(child, i))}</span>
        </li>
      )
    }
    case 'blockquote':
      return <blockquote key={key}>{(node.content ?? []).map((child, i) => renderBlock(child, i))}</blockquote>
    case 'codeBlock':
      return (
        <pre key={key}>
          <code>{plainText(node)}</code>
        </pre>
      )
    case 'calloutBlock':
    case 'toggleBlock':
    case 'card':
      return (
        <div key={key} className="app-presentation__card">
          {(node.content ?? []).map((child, i) => renderBlock(child, i))}
        </div>
      )
    case 'columnList':
      return (
        <div key={key} className="app-presentation__columns">
          {(node.content ?? []).map((col, i) => (
            <div key={i} className="app-presentation__column">
              {(col.content ?? []).map((child, j) => renderBlock(child, j))}
            </div>
          ))}
        </div>
      )
    case 'table':
      return (
        <table key={key} className="app-presentation__table">
          <tbody>
            {(node.content ?? []).map((row, ri) => (
              <tr key={ri}>
                {(row.content ?? []).map((cell, ci) => {
                  const CellTag = cell.type === 'tableHeader' ? 'th' : 'td'
                  return <CellTag key={ci}>{(cell.content ?? []).map((child, k) => renderBlock(child, k))}</CellTag>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )
    case 'media': {
      const kind = typeof node.attrs?.kind === 'string' ? node.attrs.kind : ''
      const src = typeof node.attrs?.src === 'string' ? node.attrs.src : ''
      const alt = typeof node.attrs?.alt === 'string' ? node.attrs.alt : ''
      if (kind === 'image' && isSafeMediaSource('image', src)) {
        return <img key={key} className="app-presentation__img" src={src} alt={alt} />
      }
      return null
    }
    default: {
      const text = plainText(node).trim()
      if (!text) return null
      return <p key={key}>{text}</p>
    }
  }
}

/** Fullscreen-style slide deck presentation overlay with Left/Right/Escape keyboard navigation. */
export function PresentationMode({
  doc,
  fallbackTitle,
  onClose,
}: {
  readonly doc: JSONContent
  readonly fallbackTitle: string
  readonly onClose: () => void
}) {
  const slides = useMemo(() => extractSlides(doc, fallbackTitle), [doc, fallbackTitle])
  const [index, setIndex] = useState(0)
  const clamped = Math.min(index, Math.max(0, slides.length - 1))
  const slide = slides[clamped]

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
        event.preventDefault()
        setIndex((current) => Math.min(slides.length - 1, current + 1))
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault()
        setIndex((current) => Math.max(0, current - 1))
      } else if (event.key === 'Home') {
        event.preventDefault()
        setIndex(0)
      } else if (event.key === 'End') {
        event.preventDefault()
        setIndex(slides.length - 1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [slides.length, onClose])

  const progress = slides.length > 0 ? ((clamped + 1) / slides.length) * 100 : 100

  return (
    <div className="app-presentation" role="dialog" aria-modal="true" aria-label="Presentation mode">
      <header className="app-presentation__header">
        <span className="app-presentation__deck-title">{fallbackTitle}</span>
        <button type="button" className="app-presentation__close" aria-label="Exit presentation" onClick={onClose}>
          <Icon name="close" size={16} strokeWidth={lucideStrokeForSize(16, 2)} />
          <span>Exit (Esc)</span>
        </button>
      </header>

      <div className="app-presentation__stage">
        <article className={`app-presentation__slide${slide?.isCover ? ' is-cover' : ''}`}>
          {slide?.title && <h1 className="app-presentation__slide-title">{slide.title}</h1>}
          <div className="app-presentation__slide-body">
            {(slide?.blocks ?? []).map((block, i) => renderBlock(block, i))}
          </div>
        </article>
      </div>

      <footer className="app-presentation__footer">
        <div className="app-presentation__progress" aria-hidden="true">
          <div className="app-presentation__progress-fill" style={{ width: `${progress}%` }} />
        </div>
        <div className="app-presentation__controls">
          <button
            type="button"
            disabled={clamped <= 0}
            aria-label="Previous slide"
            onClick={() => setIndex((current) => Math.max(0, current - 1))}
          >
            Previous
          </button>
          <span className="app-presentation__counter" aria-live="polite">
            {clamped + 1} / {slides.length}
          </span>
          <button
            type="button"
            disabled={clamped >= slides.length - 1}
            aria-label="Next slide"
            onClick={() => setIndex((current) => Math.min(slides.length - 1, current + 1))}
          >
            Next
          </button>
        </div>
      </footer>
    </div>
  )
}
