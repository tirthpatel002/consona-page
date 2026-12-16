// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { DatabaseHostProvider } from '../../database/ui/host'
import { createDatabaseEngine } from '../../database/engine'
import { createMemoryDatabaseStore } from '../../database/memoryStore'
import { Schema } from '@tiptap/pm/model'
import type { BlockTarget } from '../../editor/core'
import { composeBlockMenu } from '../../editor/core/gutter/composeBlockMenu'
import { DatabaseBlock, breakoutFor } from './DatabaseBlock'
import { databaseBlock } from './index'
import { databaseBlockSchema, databaseBlockTemplate } from './model'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 80)))

afterEach(() => {
  document.body.innerHTML = ''
})

describe('full width on a database block', () => {
  it('grows past the text column to the page edges, keeping the gutter, and never past them', () => {
    // A 1600 page with the 860 column and 56 of gutter: 370 free on each side.
    expect(breakoutFor(1600, 860, 56)).toBe(370)
    // Already at the page width: nothing to add.
    expect(breakoutFor(860, 860, 56)).toBe(0)
    // A page narrower than the column: never a negative margin.
    expect(breakoutFor(600, 860, 56)).toBe(0)
    // Before layout is known.
    expect(breakoutFor(0, 0, 56)).toBe(0)
  })

  it('is off by default, survives a round trip through the schema, and is toggled from the block menu', () => {
    expect(databaseBlockTemplate().fullWidth).toBe(false)
    const parsed = databaseBlockSchema.parse({ databaseId: 'db_1', fullWidth: true })
    expect(parsed.fullWidth).toBe(true)

    const actions = databaseBlock.actionsFor({ databaseId: 'db_1' })
    const toggle = actions.find((a) => a.id === 'full-width')
    expect(toggle).toBeTruthy()
    expect(toggle?.label).toBe('Full width')
    expect(toggle?.apply().fullWidth).toBe(true)
    // And back off again, reading the props it just produced.
    const on = actions.find((a) => a.id === 'full-width')
    expect(databaseBlock.actionsFor({ databaseId: 'db_1', fullWidth: true }).find((a) => a.id === 'full-width')?.label).toBe(
      'Full width on',
    )
    expect(on).toBeTruthy()
  })

  it('shows the toggle in the block menu under the block title', () => {
    const schema = new Schema({ nodes: { doc: { content: 'block+' }, paragraph: { group: 'block' }, text: {} } })
    const target: BlockTarget = {
      pos: 0,
      node: schema.node('paragraph'),
      nodeType: 'embedBlock',
      blockType: 'database',
      isEmbed: true,
      props: { databaseId: 'db_1' },
    }
    const applied: string[] = []
    const sections = composeBlockMenu({
      target,
      blockTitle: 'Database',
      propsActions: databaseBlock.actionsFor({ databaseId: 'db_1' }),
      blockActions: [],
      applyProps: (action) => {
        applied.push(action.id)
      },
      runAction: () => undefined,
    })
    const own = sections.find((s) => s.label === 'Database')
    expect(own?.items.map((i) => i.label)).toEqual(['Full width'])
    act(() => own?.items[0].select())
    expect(applied).toEqual(['full-width'])
  })

  it('sets the margins on the block itself when it is on', async () => {
    const page = document.createElement('div')
    const column = document.createElement('div')
    column.className = 'page-document'
    column.style.paddingLeft = '56px'
    column.style.paddingRight = '56px'
    Object.defineProperty(page, 'clientWidth', { value: 1600, configurable: true })
    Object.defineProperty(column, 'clientWidth', { value: 860, configurable: true })
    page.appendChild(column)
    document.body.appendChild(page)

    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'db_wide' })
    const root = createRoot(column)
    act(() =>
      root.render(
        <DatabaseHostProvider host={{ store, engine }}>
          <DatabaseBlock databaseId="db_wide" fullWidth />
        </DatabaseHostProvider>,
      ),
    )
    await settle()
    await settle()

    const shell = column.querySelector('.page-db-block') as HTMLElement
    expect(shell.className).toContain('page-db-block--full')
    expect(shell.style.marginLeft).toBe('-370px')
    expect(shell.style.marginRight).toBe('-370px')
    act(() => root.unmount())
  })
})
