import { describe, expect, it } from 'vitest'
import { createDatabaseEngine } from './engine'
import { createMemoryDatabaseStore } from './memoryStore'

async function seed() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Plan' })
  await engine.edit('d1', { steps: [{ op: 'addRow', id: 'r1', values: { title: 'Billing migration' } }] })
  return { store, engine }
}

describe('a row icon', () => {
  it('is stored on the row, not as a property value', async () => {
    const { store, engine } = await seed()
    await engine.edit('d1', { steps: [{ op: 'setRowIcon', id: 'r1', icon: '\u{1F680}' }] })
    const row = await store.getRow('d1', 'r1')
    expect(row?.icon).toBe('\u{1F680}')
    expect(Object.keys(row?.values ?? {})).toEqual(['title'])
  })

  it('survives a later value edit and can be cleared', async () => {
    const { store, engine } = await seed()
    await engine.edit('d1', { steps: [{ op: 'setRowIcon', id: 'r1', icon: '\u{1F680}' }] })
    await engine.edit('d1', { steps: [{ op: 'updateRow', id: 'r1', values: { title: 'Renamed' } }] })
    expect((await store.getRow('d1', 'r1'))?.icon).toBe('\u{1F680}')
    await engine.edit('d1', { steps: [{ op: 'setRowIcon', id: 'r1', icon: null }] })
    expect((await store.getRow('d1', 'r1'))?.icon).toBeNull()
  })

  it('refuses an icon that is not a short string', async () => {
    const { engine } = await seed()
    const longResult = await engine.edit('d1', {
      steps: [{ op: 'setRowIcon', id: 'r1', icon: 'a string far too long to be an icon' }],
    })
    expect(longResult.ok).toBe(false)
  })

  it('refuses a row that does not exist', async () => {
    const { engine } = await seed()
    const missing = await engine.edit('d1', { steps: [{ op: 'setRowIcon', id: 'nope', icon: 'x' }] })
    expect(missing.ok).toBe(false)
  })
})
