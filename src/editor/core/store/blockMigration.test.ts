import { describe, expect, it } from 'vitest'
import { hasLegacyBodyBlocks, moveLegacyBodiesIntoContainers } from './blockMigration'
import type { JsonObject } from '../json'

const legacyToggle = (body: string): JsonObject => ({
  type: 'doc',
  content: [
    {
      type: 'embedBlock',
      attrs: { blockType: 'toggle', props: { open: false, level: 2, title: 'Details', body }, blockId: 'b123456789' },
    },
  ],
})

const legacyCallout = (body: string): JsonObject => ({
  type: 'doc',
  content: [
    {
      type: 'embedBlock',
      attrs: { blockType: 'callout', props: { variant: 'warning', title: 'Heads up', body }, blockId: 'b987654321' },
    },
  ],
})

describe('legacy body blocks become containers', () => {
  it('moves a toggle body into one paragraph per line, keeping its other props and its id', () => {
    const doc = moveLegacyBodiesIntoContainers(legacyToggle('first line\nsecond line'))
    expect(doc).toEqual({
      type: 'doc',
      content: [
        {
          type: 'toggleBlock',
          attrs: { blockId: 'b123456789', props: { open: false, level: 2, title: 'Details' } },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'first line' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'second line' }] },
          ],
        },
      ],
    })
  })

  it('gives an empty body one empty paragraph so the container still has a caret target', () => {
    const doc = moveLegacyBodiesIntoContainers(legacyToggle(''))
    const nodes = (doc as { content?: { content?: unknown[] }[] }).content
    const container = nodes?.[0]
    expect(container?.content).toEqual([{ type: 'paragraph' }])
  })

  it('converts a callout and keeps its variant and title', () => {
    const doc = moveLegacyBodiesIntoContainers(legacyCallout('careful'))
    const nodes = (doc as { content?: { type?: string; attrs?: { props?: unknown } }[] }).content
    const container = nodes?.[0]
    expect(container?.type).toBe('calloutBlock')
    expect(container?.attrs?.props).toEqual({ variant: 'warning', title: 'Heads up' })
  })

  it('is idempotent: a second pass changes nothing', () => {
    const once = moveLegacyBodiesIntoContainers(legacyToggle('a\nb'))
    const twice = moveLegacyBodiesIntoContainers(once)
    expect(twice).toEqual(once)
    expect(hasLegacyBodyBlocks(once)).toBe(false)
  })

  it('converts inside layout containers too, and leaves other blocks alone', () => {
    const doc: JsonObject = {
      type: 'doc',
      content: [
        {
          type: 'columnList',
          attrs: { layout: 'columns' },
          content: [
            {
              type: 'column',
              attrs: { width: 1 },
              content: [(legacyToggle('inside') as { content: JsonObject[] }).content[0] as JsonObject],
            },
          ],
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'untouched' }] },
      ],
    }
    const migrated = moveLegacyBodiesIntoContainers(doc) as {
      content?: { content?: { content?: { type?: string }[] }[] }[]
    }
    const column = migrated.content?.[0]?.content?.[0]
    expect(column?.content?.[0]?.type).toBe('toggleBlock')
    expect(migrated.content?.[1]).toEqual({
      content: [{ text: 'untouched', type: 'text' }],
      type: 'paragraph',
    })
  })
})
