import { describe, expect, it } from 'vitest'
import { composePlugins } from '../core'
import { calloutPlugin } from '../../blocks/callout'
import { equationPlugin } from '../../blocks/equation'
import { mermaidPlugin } from '../../blocks/mermaid'
import { caps, editSchema, normalizeOpsStep, toEngine } from './ops'

describe('page ops', () => {
  it('normalizes flat set patches and maps to engine steps', () => {
    expect(normalizeOpsStep({ set: 'b3', variant: 'warning' })).toEqual({
      set: 'b3',
      props: { variant: 'warning' },
    })
    const mapped = toEngine(
      [
        { md: 'b1', to: 'Hi **x**' },
        { set: 'b3', variant: 'warning' },
      ],
      {
        rev: 'r1',
        rid: 'req-1',
      },
    )
    expect(mapped).toEqual({
      ok: true,
      request: {
        baseRevision: 'r1',
        requestId: 'req-1',
        steps: [
          { op: 'replaceMarkdown', id: 'b1', text: 'Hi **x**' },
          { op: 'updateEmbed', id: 'b3', props: { variant: 'warning' } },
        ],
      },
    })
  })

  it('caps derives writable embeds from the registry (single source of truth)', () => {
    const registry = composePlugins([calloutPlugin, mermaidPlugin, equationPlugin])
    const catalog = caps(registry.blocks)
    expect(catalog.steps).toEqual(['md', 'add', 'set', 'embed', 'del', 'move'])
    const callout = catalog.blocks.find((block) => block.type === 'callout')
    expect(callout?.write).toBe(true)
    expect(callout?.props).toMatchObject({ type: 'object' })
    expect(callout?.template).toMatchObject({ variant: 'info', body: expect.any(String) })
    const schema = editSchema(catalog.blocks.filter((b) => b.write).map((b) => b.type))
    expect(schema).toMatchObject({ title: 'page.edit', type: 'object' })
  })
})
