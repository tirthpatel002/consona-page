import { describe, expect, it } from 'vitest'
import { everyTypeValues, schemaWithEveryType } from './conformance'
import { propertyType, isIsoDate } from './properties'
import {
  addProperty,
  convertValue,
  DatabaseSchemaError,
  defaultView,
  getProperty,
  makeProperty,
  migrateDatabase,
  newDatabaseSchema,
  parseRowValues,
  removeProperty,
  renameProperty,
  reorderProperty,
  updatePropertyConfig,
  UnsupportedDatabaseFormatError,
  validateSchema,
  valueToText,
  type DatabaseMigration,
} from './schema'
import { DATABASE_FORMAT, MAX_PROPERTIES, type Property } from './types'

const code = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof DatabaseSchemaError ? error.code : 'other'
  }
  return undefined
}
const prop = (schema: ReturnType<typeof newDatabaseSchema>, id: string): Property => {
  const found = getProperty(schema, id)
  if (!found) throw new Error('missing ' + id)
  return found
}

describe('property types', () => {
  it('registers every type with defaults that parse', () => {
    for (const type of [
      'title',
      'text',
      'number',
      'select',
      'multi_select',
      'status',
      'date',
      'checkbox',
      'url',
      'email',
      'phone',
      'files',
      'created_time',
      'last_edited_time',
      'unique_id',
    ] as const) {
      const def = propertyType(type)
      expect((def.parseConfig as (raw: unknown) => { ok: boolean })(def.defaultConfig()).ok).toBe(true)
    }
  })

  it('validates dates, including impossible days and range order', () => {
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('2026-12-04')).toBe(true)
    expect(isIsoDate('2026-12-04T09:30')).toBe(true)
    const date = propertyType('date')
    const cfg = date.defaultConfig()
    expect(date.parseValue({ start: '2026-12-04', end: '2026-12-03' }, cfg).ok).toBe(false)
    expect(date.parseValue({ start: '2026-12-04', end: '2026-12-05T10:00' }, cfg).ok).toBe(false)
    expect(date.parseValue({ start: '2026-12-04', timeZone: 'Not/AZone' }, cfg).ok).toBe(false)
    expect(date.parseValue({ start: '2026-12-04', reminder: -1 }, cfg).ok).toBe(false)
    expect(date.parseValue({ start: '2026-12-04', end: '2026-12-06' }, cfg).ok).toBe(true)
    expect(date.parseValue(null, cfg).ok).toBe(true)
  })

  it('rejects unsafe links, bad emails and phones, and non-finite numbers', () => {
    const cfg = {} as Record<string, never>
    expect(propertyType('url').parseValue('javascript:alert(1)', cfg).ok).toBe(false)
    expect(propertyType('url').parseValue('data:text/html,hi', cfg).ok).toBe(false)
    expect(propertyType('url').parseValue('https://a.example', cfg).ok).toBe(true)
    expect(propertyType('url').parseValue('example.com/path', cfg).ok).toBe(true)
    expect(propertyType('email').parseValue('nope', cfg).ok).toBe(false)
    expect(propertyType('email').parseValue('a@b.co', cfg).ok).toBe(true)
    expect(propertyType('phone').parseValue('call me', cfg).ok).toBe(false)
    expect(propertyType('number').parseValue(Number.NaN, propertyType('number').defaultConfig()).ok).toBe(false)
    expect(propertyType('number').parseValue(Infinity, propertyType('number').defaultConfig()).ok).toBe(false)
  })

  it('checks option references, duplicate options and status groups', () => {
    const select = propertyType('select')
    expect(
      select.parseConfig({
        options: [
          { id: 'a', name: 'A', color: 'red' },
          { id: 'b', name: 'a', color: 'red' },
        ],
      }).ok,
    ).toBe(false)
    expect(select.parseConfig({ options: [{ id: 'a', name: 'A,B', color: 'red' }] }).ok).toBe(false)
    expect(select.parseConfig({ options: [{ id: 'a', name: 'A', color: 'chartreuse' }] }).ok).toBe(false)
    const status = propertyType('status')
    expect(status.parseConfig(undefined).ok).toBe(true)
    expect(status.parseConfig({ options: [{ id: 'a', name: 'A', color: 'red' }], groups: [] }).ok).toBe(false)
    expect(
      status.parseConfig({
        options: [{ id: 'a', name: 'A', color: 'red' }],
        groups: [{ id: 'g', name: 'G', color: 'red', optionIds: ['a', 'zzz'] }],
      }).ok,
    ).toBe(false)
  })

  it('files accept a blob or an http link, never both and never other schemes', () => {
    const files = propertyType('files')
    const cfg = {} as Record<string, never>
    expect(files.parseValue([{ name: 'a', blobId: 'b1' }], cfg).ok).toBe(true)
    expect(files.parseValue([{ name: 'a', blobId: 'b1', url: 'https://x.example' }], cfg).ok).toBe(false)
    expect(files.parseValue([{ name: 'a', url: 'javascript:1' }], cfg).ok).toBe(false)
    expect(files.parseValue([{ name: 'a', url: 'https://x.example/f' }], cfg).ok).toBe(true)
  })
})

describe('schema', () => {
  it('starts with one title property and one table view', () => {
    const schema = newDatabaseSchema('Tasks')
    expect(schema.properties.map((p) => p.type)).toEqual(['title'])
    expect(schema.views.map((v) => v.layout)).toEqual(['table'])
    expect(validateSchema(schema)).toBe(schema)
  })

  it('accepts a schema with every property type', () => {
    expect(() => validateSchema(schemaWithEveryType())).not.toThrow()
  })

  it('requires exactly one title and unique names (ignoring case)', () => {
    const schema = newDatabaseSchema()
    expect(code(() => addProperty(schema, makeProperty('Other title', 'title')))).toBe('title_exists')
    const withText = addProperty(schema, makeProperty('Notes', 'text'))
    expect(code(() => addProperty(withText, makeProperty('notes', 'text')))).toBe('duplicate_name')
    expect(code(() => renameProperty(withText, 'title', 'NOTES'))).toBe('duplicate_name')
    expect(code(() => removeProperty(withText, 'title'))).toBe('title_required')
    expect(code(() => validateSchema({ ...schema, properties: [] }))).toBe('no_title')
  })

  it('enforces the 500 property limit', () => {
    let schema = newDatabaseSchema()
    for (let i = 1; i < MAX_PROPERTIES; i++) schema = addProperty(schema, makeProperty(`P${String(i)}`, 'text'))
    expect(schema.properties.length).toBe(MAX_PROPERTIES)
    expect(code(() => addProperty(schema, makeProperty('One too many', 'text')))).toBe('too_many_properties')
  })

  it('renames, reorders and edits settings without touching other properties', () => {
    let schema = addProperty(newDatabaseSchema(), makeProperty('Kind', 'select', undefined, 'kind'))
    schema = addProperty(schema, makeProperty('Notes', 'text', undefined, 'notes'))
    schema = renameProperty(schema, 'notes', 'Details')
    expect(prop(schema, 'notes').name).toBe('Details')
    schema = reorderProperty(schema, 'notes', 0)
    expect(schema.properties.map((p) => p.id)).toEqual(['notes', 'title', 'kind'])
    schema = updatePropertyConfig(schema, 'kind', { options: [{ id: 'a', name: 'A', color: 'red' }] })
    expect(prop(schema, 'kind').config).toEqual({ options: [{ id: 'a', name: 'A', color: 'red' }] })
    expect(code(() => updatePropertyConfig(schema, 'kind', { options: 'no' }))).toBe('invalid_config')
    expect(code(() => renameProperty(schema, 'nope', 'x'))).toBe('unknown_property')
  })

  it('removing a property also removes it from views', () => {
    let schema = addProperty(newDatabaseSchema(), makeProperty('Kind', 'text', undefined, 'kind'))
    const view = {
      ...defaultView('table'),
      filter: {
        and: [
          { property: 'kind', op: 'is_empty' },
          { property: 'title', op: 'is_not_empty' },
        ],
      },
      sorts: [{ property: 'kind', direction: 'asc' as const }],
      columns: [{ property: 'kind', visible: true }],
      calculations: { kind: 'count' as const },
    }
    schema = { ...schema, views: [view] }
    const after = removeProperty(schema, 'kind').views[0]
    expect(after?.filter).toEqual({ and: [{ property: 'title', op: 'is_not_empty' }] })
    expect(after?.sorts).toEqual([])
    expect(after?.columns).toEqual([])
    expect(after?.calculations).toEqual({})
  })
})

describe('row values', () => {
  const schema = schemaWithEveryType()
  it('accepts values of every type and keeps them as given', () => {
    const { uid, ...rest } = everyTypeValues
    expect(parseRowValues(schema, rest)).toEqual(rest)
    expect(uid).toBe(7)
    expect(parseRowValues(schema, everyTypeValues, { allowReadOnly: true })).toEqual(everyTypeValues)
  })

  it('drops empty values and refuses unknown, computed, read-only and invalid ones', () => {
    expect(parseRowValues(schema, { text: '', number: null, multi: [], check: false })).toEqual({})
    expect(code(() => parseRowValues(schema, { nope: 'x' }))).toBe('unknown_property')
    expect(code(() => parseRowValues(schema, { created: 'x' }))).toBe('computed_property')
    expect(code(() => parseRowValues(schema, { uid: 3 }))).toBe('read_only_property')
    expect(code(() => parseRowValues(schema, { select: 'zzz' }))).toBe('invalid_value')
    expect(code(() => parseRowValues(schema, { number: '5' }))).toBe('invalid_value')
  })
})

describe('type conversion', () => {
  const schema = schemaWithEveryType()
  const from = (id: string) => prop(schema, id)
  it('converts to text through the readable form of each value', () => {
    const text = makeProperty('t', 'text')
    expect(convertValue(from('select'), text, 'a')).toBe('A')
    expect(convertValue(from('multi'), text, ['x', 'y'])).toBe('X, Y')
    expect(convertValue(from('number'), text, 12.5)).toBe('12.5')
    expect(valueToText(from('uid'), 7)).toBe('T-7')
  })
  it('converts text to number, select, checkbox and date when it fits, and clears it when it does not', () => {
    const number = makeProperty('n', 'number')
    expect(convertValue(from('text'), number, '1,234')).toBe(1234)
    expect(convertValue(from('text'), number, 'abc')).toBeUndefined()
    expect(convertValue(from('text'), from('select'), 'b')).toBe('b')
    expect(convertValue(from('text'), from('select'), 'zzz')).toBeUndefined()
    expect(convertValue(from('text'), from('check'), 'yes')).toBe(true)
    expect(convertValue(from('text'), from('date'), '2026-12-04')).toEqual({ start: '2026-12-04' })
    expect(convertValue(from('text'), from('date'), 'someday')).toBeUndefined()
    expect(convertValue(from('text'), from('created'), 'x')).toBeUndefined()
  })
})

describe('migration', () => {
  it('upgrades a record from before views existed and leaves a current one alone', () => {
    const old = {
      id: 'd',
      schema: {
        title: 'Old',
        dataSourceId: 'ds',
        properties: [{ id: 'title', name: 'Name', type: 'title', config: {} }],
      },
    }
    const up = migrateDatabase(old)
    expect(up.format).toBe(DATABASE_FORMAT)
    const schema = up.schema as { views: unknown[]; locked: boolean }
    expect(schema.views.length).toBe(1)
    expect(schema.locked).toBe(false)
    expect(migrateDatabase(up)).toEqual(up)
  })

  it('runs every step in order and refuses newer or broken records', () => {
    const steps: DatabaseMigration[] = [
      (r) => ({ ...r, format: 1, trail: 'a' }),
      (r) => ({ ...r, format: 2, trail: String(r.trail) + 'b' }),
    ]
    expect(migrateDatabase({ id: 'd', schema: {} }, steps, 2).trail).toBe('ab')
    expect(() => migrateDatabase({ id: 'd', format: 9, schema: {} })).toThrow(UnsupportedDatabaseFormatError)
    expect(() => migrateDatabase({ id: 'd', format: -1, schema: {} })).toThrow(UnsupportedDatabaseFormatError)
    expect(() => migrateDatabase({ id: 'd', schema: {} }, [(r) => r], 1)).toThrow('did not advance')
    expect(() => migrateDatabase({ id: 'd', schema: {} }, [], 1)).toThrow(UnsupportedDatabaseFormatError)
  })
})
