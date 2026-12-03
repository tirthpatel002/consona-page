import { describe, expect, it } from 'vitest'
import { createMemoryRegistryStorage, createMemoryStore, createPageRegistry } from './index'
import { duplicatePage } from './duplicate'

const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

describe('duplicatePage', () => {
  it('copies the body and subtree after the original', async () => {
    const pages = createMemoryStore()
    const registry = createPageRegistry({ storage: createMemoryRegistryStorage(), pages })
    const a = await registry.create({ title: 'A' })
    const b = await registry.create({ title: 'B' })
    const child = await registry.create({ parentId: a.id, title: 'Kid' })
    await pages.put(a.id, doc('alpha'))
    await pages.put(child.id, doc('kid body'))
    const copy = await duplicatePage({ registry, pages }, a.id)
    expect(copy).not.toBeNull()
    const top = await registry.children(null)
    expect(top.map((p) => p.title)).toEqual(['A', 'A (copy)', 'B'])
    expect(top[2]?.id).toBe(b.id)
    expect((await pages.get(copy ?? ''))?.doc).toEqual(doc('alpha'))
    const kids = await registry.children(copy ?? '')
    expect(kids.map((k) => k.title)).toEqual(['Kid'])
    expect((await pages.get(kids[0]?.id ?? ''))?.doc).toEqual(doc('kid body'))
    expect(kids[0]?.id).not.toBe(child.id)
  })
  it('returns null for a trashed or missing page', async () => {
    const pages = createMemoryStore()
    const registry = createPageRegistry({ storage: createMemoryRegistryStorage(), pages })
    const a = await registry.create({ title: 'A' })
    await registry.moveToTrash(a.id)
    expect(await duplicatePage({ registry, pages }, a.id)).toBeNull()
    expect(await duplicatePage({ registry, pages }, 'nope')).toBeNull()
  })
})
