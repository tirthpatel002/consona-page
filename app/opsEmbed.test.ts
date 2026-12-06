// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createTestEditor } from '../src/editor/core'
import { createPageEngine, toEngine, type MarkdownCodec } from '../src/editor/engine'
import { fromMarkdown, inlineToMarkdown, parseInline } from '../src/plugins/export/markdown'
import { pagePlugins } from './plugins'

const codec: MarkdownCodec = {
  parseInline: (text) => parseInline(text),
  parseBlocks: (text) => fromMarkdown(text).content ?? [],
  inlineToMarkdown: (content) => inlineToMarkdown(content),
}

describe('ops embed CRUD', () => {
  it('inserts, patches, reads, and deletes a callout via short steps', () => {
    const { editor, destroy, registry } = createTestEditor({
      plugins: pagePlugins,
      content: '<p>intro</p>',
    })
    const engine = createPageEngine({ editor, markdown: codec })
    const after = engine.outline().blocks[0]?.id
    expect(after).toBeTruthy()
    const rev = engine.revision()
    const insert = toEngine(
      [{ embed: after as string, type: 'callout', props: { variant: 'info', body: 'Ship it' } }],
      {
        rev,
        rid: 'e1',
      },
    )
    expect(insert.ok).toBe(true)
    if (!insert.ok) return destroy()
    expect(engine.edit(insert.request).ok).toBe(true)

    const callout = engine.outline().blocks.find((b) => b.type === 'callout')
    expect(callout?.text).toContain('info')
    const view = engine.block((callout as { id: string }).id)
    expect(view).toMatchObject({ kind: 'embed', type: 'callout', write: true })

    const compact = engine.readCompact()
    expect(compact?.text).toMatch(/::callout /)

    const patch = toEngine([{ set: (callout as { id: string }).id, variant: 'warning' }], {
      rev: engine.revision(),
      rid: 'e2',
    })
    expect(patch.ok).toBe(true)
    if (!patch.ok) return destroy()
    expect(engine.edit(patch.request).ok).toBe(true)
    expect(engine.block((callout as { id: string }).id)).toMatchObject({
      kind: 'embed',
      props: expect.objectContaining({ variant: 'warning', body: 'Ship it' }),
    })

    const bad = toEngine([{ set: (callout as { id: string }).id, variant: 'nope' }], {
      rev: engine.revision(),
      rid: 'e3',
    })
    expect(bad.ok).toBe(true)
    if (bad.ok) expect(engine.edit(bad.request).ok).toBe(false)

    const del = toEngine([{ del: (callout as { id: string }).id }], { rev: engine.revision(), rid: 'e4' })
    expect(del.ok).toBe(true)
    if (del.ok) expect(engine.edit(del.request).ok).toBe(true)
    expect(engine.block((callout as { id: string }).id)).toBeNull()
    expect(registry.blocks.get('callout')?.ops.write).toBe(true)
    destroy()
  })
})
