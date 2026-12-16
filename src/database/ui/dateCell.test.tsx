// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { makeProperty } from '../schema'
import type { StoredRow } from '../types'
import { CellDisplay, CellEditor } from './cells'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ''
})

const row = (values: StoredRow['values']): StoredRow => ({ id: 'r1', databaseId: 'd1', values, revision: 1, seq: 0, createdAt: 0, updatedAt: 0 })

function show(values: StoredRow['values']) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() =>
    root.render(<CellDisplay property={makeProperty('Due', 'date', undefined, 'due')} row={row(values)} />),
  )
  return { el, unmount: () => act(() => root.unmount()) }
}

describe('a date cell', () => {
  it('reads as a date, not as the stored ISO string', () => {
    const { el, unmount } = show({ due: { start: '2027-02-19' } })
    expect(el.textContent).toBe('Feb 19, 2027')
    expect(el.textContent).not.toContain('2027-02-19')
    unmount()
  })

  it('is a chip with a calendar icon, like the other typed cells', () => {
    const { el, unmount } = show({ due: { start: '2027-01-19', end: '2027-01-21' } })
    const chip = document.querySelector('.page-db__date')
    expect(chip).not.toBeNull()
    expect(chip?.className).toContain('page-db__chip')
    expect(chip?.querySelector('svg')).not.toBeNull()
    expect(chip?.textContent).toBe('Jan 19 → 21, 2027')
    unmount()
  })

  it('draws nothing for an empty date', () => {
    const { el, unmount } = show({})
    expect(el.textContent).toBe('')
    expect(document.querySelector('.page-db__chip')).toBeNull()
    unmount()
  })
})

describe('a date cell with a range stays on one line', () => {
  function edit(values: StoredRow['values']) {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() =>
      root.render(
        <CellEditor
          property={makeProperty('Due', 'date', undefined, 'due')}
          row={row(values)}
          onCommit={() => {}}
        />,
      ),
    )
    return { el, unmount: () => act(() => root.unmount()) }
  }

  it('keeps the range toggle out of the cell and in the calendar', () => {
    const { el, unmount } = edit({ due: { start: '2027-01-19', end: '2027-01-21' } })
    // Two triggers and an arrow, nothing else: a text button here used to push the
    // cell onto a second line and every row to 57px.
    expect(document.querySelectorAll('.page-db__dateinput').length).toBe(2)
    expect(document.querySelector('.page-db__date-arrow')).not.toBeNull()
    expect(el.textContent).not.toContain('End date')
    expect(el.textContent).not.toContain('No end')
    // The toggle is in the calendar footer, where it has room to say what it does.
    act(() => {
      document.querySelector<HTMLButtonElement>('[aria-label="Due start"]')?.click()
    })
    expect(document.body.textContent).toContain('Remove end date')
    unmount()
  })
})
