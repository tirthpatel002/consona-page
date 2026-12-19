import { mergeAttributes, Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { Icon, lucideStrokeForSize } from '../../editor/core'
import { formatRelativeDate } from './dates'
import { getMentionsHost } from './host'
import type { MentionKind, MentionsHost } from './types'

const VALID_KINDS: ReadonlySet<string> = new Set(['person', 'page', 'date'])

const parseKind = (raw: string | null): MentionKind => (raw && VALID_KINDS.has(raw) ? (raw as MentionKind) : 'person')

const avatarInitial = (label: string): string => {
  const trimmed = label.trim()
  return trimmed ? trimmed[0].toUpperCase() : '?'
}

function createMentionChipView(getHost: () => MentionsHost | null) {
  return function MentionChipView({ node }: ReactNodeViewProps) {
    const kind = parseKind(typeof node.attrs.kind === 'string' ? node.attrs.kind : null)
    const id = typeof node.attrs.id === 'string' ? node.attrs.id : ''
    const label = typeof node.attrs.label === 'string' ? node.attrs.label : ''
    const date = typeof node.attrs.date === 'string' && node.attrs.date ? node.attrs.date : null

    if (kind === 'page') {
      const open = (event: MouseEvent | KeyboardEvent) => {
        event.preventDefault()
        event.stopPropagation()
        if (id) getHost()?.onOpenPage?.(id)
      }
      return (
        <NodeViewWrapper
          as="span"
          className="page-mention page-mention--page"
          data-mention=""
          data-mention-kind="page"
          data-mention-id={id}
          role="link"
          tabIndex={0}
          title={label ? `Open "${label}"` : 'Open page'}
          onClick={open}
          onKeyDown={(event: KeyboardEvent<HTMLSpanElement>) => {
            if (event.key === 'Enter' || event.key === ' ') open(event)
          }}
        >
          <span className="page-mention__icon" aria-hidden="true">
            <Icon name="file-text" size={12} strokeWidth={lucideStrokeForSize(12, 2)} />
          </span>
          <span className="page-mention__label">{label || 'Untitled'}</span>
        </NodeViewWrapper>
      )
    }

    if (kind === 'date') {
      const display = date ? formatRelativeDate(date) : label
      return (
        <NodeViewWrapper
          as="span"
          className="page-mention page-mention--date"
          data-mention=""
          data-mention-kind="date"
          data-mention-id={id}
          data-mention-date={date ?? undefined}
          title={date ?? display}
        >
          <span className="page-mention__icon" aria-hidden="true">
            <Icon name="calendar" size={12} strokeWidth={lucideStrokeForSize(12, 2)} />
          </span>
          <span className="page-mention__label">{display}</span>
        </NodeViewWrapper>
      )
    }

    return (
      <NodeViewWrapper
        as="span"
        className="page-mention page-mention--person"
        data-mention=""
        data-mention-kind="person"
        data-mention-id={id}
      >
        <span className="page-mention__avatar" aria-hidden="true">
          {avatarInitial(label)}
        </span>
        <span className="page-mention__label">{label || 'Unknown'}</span>
      </NodeViewWrapper>
    )
  }
}

export function createMentionNode(getHost: () => MentionsHost | null = getMentionsHost) {
  return Node.create({
    name: 'mention',
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,

    addAttributes() {
      return {
        kind: {
          default: 'person',
          parseHTML: (element: HTMLElement) => parseKind(element.getAttribute('data-mention-kind')),
          renderHTML: (attrs: Record<string, unknown>) => ({
            'data-mention-kind': parseKind(typeof attrs.kind === 'string' ? attrs.kind : null),
          }),
        },
        id: {
          default: '',
          parseHTML: (element: HTMLElement) => element.getAttribute('data-mention-id') ?? '',
          renderHTML: (attrs: Record<string, unknown>) => ({
            'data-mention-id': typeof attrs.id === 'string' ? attrs.id : '',
          }),
        },
        label: {
          default: '',
          parseHTML: (element: HTMLElement) =>
            element.getAttribute('data-mention-label') ?? element.textContent?.replace(/^@/, '') ?? '',
          renderHTML: (attrs: Record<string, unknown>) => ({
            'data-mention-label': typeof attrs.label === 'string' ? attrs.label : '',
          }),
        },
        date: {
          default: null,
          parseHTML: (element: HTMLElement) => element.getAttribute('data-mention-date') || null,
          renderHTML: (attrs: Record<string, unknown>) =>
            typeof attrs.date === 'string' && attrs.date ? { 'data-mention-date': attrs.date } : {},
        },
      }
    },

    parseHTML() {
      return [{ tag: 'span[data-mention]' }]
    },

    renderHTML({ node, HTMLAttributes }) {
      const kind = parseKind(typeof node.attrs.kind === 'string' ? node.attrs.kind : null)
      const label = typeof node.attrs.label === 'string' ? node.attrs.label : ''
      const date = typeof node.attrs.date === 'string' ? node.attrs.date : null
      const display = kind === 'date' && date ? formatRelativeDate(date) : label
      return [
        'span',
        mergeAttributes(HTMLAttributes, {
          'data-mention': '',
          class: `page-mention page-mention--${kind}`,
        }),
        `@${display}`,
      ]
    },

    renderText({ node }) {
      const kind = parseKind(typeof node.attrs.kind === 'string' ? node.attrs.kind : null)
      const label = typeof node.attrs.label === 'string' ? node.attrs.label : ''
      const date = typeof node.attrs.date === 'string' ? node.attrs.date : null
      return `@${kind === 'date' && date ? formatRelativeDate(date) : label}`
    },

    addNodeView() {
      return ReactNodeViewRenderer(createMentionChipView(getHost), { as: 'span', className: 'page-mention-wrap' })
    },
  })
}

export const MentionNode = createMentionNode()
