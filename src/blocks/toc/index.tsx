import { useEffect, useState } from 'react'
import * as z from 'zod/mini'
import { blockPlugin, defineBlock, type DocHeading } from '../../editor/core'

const tocSchema = z.object({})

type TocProps = z.infer<typeof tocSchema>

const tocTemplate = (): TocProps => ({})

function Toc({ headings }: { readonly headings: readonly DocHeading[] }) {
  if (headings.length === 0) return <p className="page-toc__empty">No headings on this page yet.</p>
  const min = Math.min(...headings.map((h) => h.level))
  return (
    <nav className="page-toc" aria-label="Table of contents">
      <ul className="page-toc__list">
        {headings.map((h, i) => (
          <li key={i} className="page-toc__item" style={{ paddingLeft: `${String((h.level - min) * 1.25)}rem` }}>
            {h.text || 'Untitled heading'}
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** An outline of the page's headings, refreshed as they change. Props are empty: the content comes from the doc. */
function TocView({
  docHeadings,
  onDocChange,
}: {
  readonly docHeadings?: () => readonly DocHeading[]
  readonly onDocChange?: (listener: () => void) => () => void
}) {
  const [, bump] = useState(0)
  useEffect(() => onDocChange?.(() => bump((n) => n + 1)), [onDocChange])
  return <Toc headings={docHeadings?.() ?? []} />
}

export const tocBlock = defineBlock<TocProps>({
  type: 'toc',
  title: 'Table of contents',
  description: 'List of the page’s headings',
  keywords: ['toc', 'outline', 'contents', 'headings'],
  schema: tocSchema,
  template: tocTemplate,
  ops: { write: true, hint: 'no props; renders the page headings' },
  render: (_props, { docHeadings, onDocChange }) => <TocView docHeadings={docHeadings} onDocChange={onDocChange} />,
})

export const tocPlugin = blockPlugin(tocBlock)
