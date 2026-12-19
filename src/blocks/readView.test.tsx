// @vitest-environment jsdom
// The read view is what a reader sees: no prompts, no "click to add", no "type here". Every block type is
// rendered the way the page renders it outside the editor, and the text it draws must carry no such affordance.
// This is the check that stops the class of bug returning: a new block type is covered the moment it registers.
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { containerPlugin, createTestEditor } from '../editor/core'
import { textPlugin } from '../plugins/text'
import { mediaPlugin } from '../plugins/media'
import {
  breadcrumbPlugin,
  calloutPlugin,
  calloutContainer,
  cardPlugin,
  embedPlugin,
  equationPlugin,
  mermaidPlugin,
  tabsPlugin,
  tocPlugin,
  togglePlugin,
  toggleContainer,
  tablePlugin,
  databasePlugin,
  linkedDatabasePlugin,
  templateButtonPlugin,
} from './index'
import { createSyncedPlugin } from './synced'

/** Editor-only wording. None of it may reach a reader. */
const AFFORDANCES = [
  'Add a caption',
  'type here and every copy updates',
  'Click to add breadcrumb',
  'Paste a link to embed',
  'Add a note',
  'Empty equation',
  'Empty card',
  'Click to add equation',
  'Add a section',
]

const fakePages = {
  get: async () => null,
  set: async () => 1,
  subscribe: () => () => {},
  list: async () => [],
} as never

function readViewTexts(): Map<string, string> {
  const { editor, destroy } = createTestEditor({
    plugins: [
      textPlugin(),
      mediaPlugin,
      breadcrumbPlugin,
      containerPlugin(calloutContainer),
      containerPlugin(toggleContainer),
      calloutPlugin,
      equationPlugin,
      mermaidPlugin,
      tabsPlugin,
      tocPlugin,
      togglePlugin,
      cardPlugin,
      embedPlugin,
      tablePlugin,
      databasePlugin,
      linkedDatabasePlugin,
      createSyncedPlugin({ pages: fakePages }),
      templateButtonPlugin,
    ],
  })
  const blocks = editor.storage.embedBlock.blocks as unknown as Map<
    string,
    {
      createProps(): unknown
      validate(raw: unknown): { ok: true; render(host: unknown): unknown } | { ok: false; issues: readonly string[] }
    }
  >
  const texts = new Map<string, string>()
  for (const [type, module] of blocks) {
    const props = module.createProps()
    const validation = module.validate(props)
    expect(validation.ok, `${type} does not validate its own template props`).toBe(true)
    if (!validation.ok) continue
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() =>
      root.render(
        validation.render({
          editable: false,
          updateProps: () => {},
          selectBlock: () => {},
          docHeadings: () => [],
        }) as never,
      ),
    )
    texts.set(type, (el.textContent ?? '').replace(/\s+/g, ' ').trim())
    act(() => root.unmount())
    el.remove()
  }
  destroy()
  return texts
}

describe('a block drawn outside the editor', () => {
  const texts = readViewTexts()

  it('renders every registered block type', () => {
    expect([...texts.keys()].sort()).toEqual(
      [
        'breadcrumb',
        'callout',
        'database',
        'embed',
        'equation',
        'linked_database',
        'mermaid',
        'synced',
        'tabs',
        'templateButton',
        'toc',
        'toggle',
      ].sort(),
    )
  })

  it('carries no editor-only wording', () => {
    const leaks: string[] = []
    for (const [type, text] of texts) {
      for (const phrase of AFFORDANCES) {
        if (text.includes(phrase)) leaks.push(`${type}: "${phrase}"`)
      }
    }
    expect(leaks).toEqual([])
  })
})
