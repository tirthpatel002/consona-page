// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RelationCell } from './cells'
import type { Property } from '../types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
// jsdom has no file: URL for import.meta, so read the stylesheet from the repo root.
const css = readFileSync(`${process.cwd()}/src/database/ui/database.css`, 'utf8')
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 60)))

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`)
  expect(start).toBeGreaterThan(-1)
  return css.slice(start, css.indexOf('}', start))
}

const relation: Property = {
  id: 'hires',
  name: 'Hires',
  type: 'relation',
  config: { targetDatabaseId: 'db_hiring', reverseId: null, limitOne: false },
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('chips in a cell', () => {
  it('lays the related pages out in a wrapping row, with the add control at the end of the last line', async () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    const onCommit = vi.fn()
    act(() =>
      root.render(
        <RelationCell
          property={relation}
          ids={['h1', 'h2', 'h3']}
          titles={new Map([
            ['h1', 'Nadia Rahman'],
            ['h2', 'Ivy Chen'],
            ['h3', 'Marcus Bell'],
          ])}
          options={[
            { id: 'h1', title: 'Nadia Rahman' },
            { id: 'h2', title: 'Ivy Chen' },
            { id: 'h3', title: 'Marcus Bell' },
            { id: 'h4', title: 'Owen Petrov' },
          ]}
          onCommit={onCommit}
        />,
      ),
    )
    await settle()

    const row = el.querySelector('.page-db__chips.page-db__relation')
    expect(row).not.toBeNull()
    // Every chip and the add control are children of that one row, so they flow and wrap together.
    const chips = [...(row?.querySelectorAll('.page-db__chip') ?? [])]
    expect(chips.map((c) => c.textContent?.replace('×', '').trim())).toEqual([
      'Nadia Rahman',
      'Ivy Chen',
      'Marcus Bell',
    ])
    const add = row?.querySelector('[aria-label="Add to Hires"]')
    expect(add).not.toBeNull()
    expect(add?.parentElement).toBe(row)
    // A chip-sized button, not a wide "+ Add" that is forced onto its own line.
    expect(add?.className).toContain('page-db__sel--chip')
    expect(add?.textContent?.trim()).toBe('+')

    // And the stylesheet really wraps that row, with one shared gap.
    const rowCss = block('.page-db__chips')
    expect(rowCss).toContain('display: inline-flex')
    expect(rowCss).toContain('flex-wrap: wrap')
    expect(rowCss).toContain('gap: var(--db-chip-gap)')
    expect(block('.page-db__relation')).toContain('gap: var(--db-chip-gap)')
    expect(css).toContain('--db-chip-gap:')
    act(() => root.unmount())
  })
})
