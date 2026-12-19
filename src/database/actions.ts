import type { ActionStep, Property, StoredRow } from './types'
import type { JsonValue } from '../editor/core/json'
import type { DatabaseEngine } from './engine'
import { isHttpUrl } from './properties'
import { valueToText } from './schema'

export type { ActionStep } from './types'
export { parseActionSteps } from './properties'

/** What the host (or the UI) provides for steps the engine cannot do itself. */
export interface ActionHooks {
  /** Ask the user before continuing. Returning false stops the remaining steps. */
  readonly confirm?: (message: string) => boolean | Promise<boolean>
  readonly openPage?: (pageId: string) => void
  readonly openUrl?: (url: string) => void
  /** External actions: the host decides what `name` means. */
  readonly external?: (name: string, payload: JsonValue | undefined, context: ActionContext) => void | Promise<void>
}

export interface ActionContext {
  /** Database the action started from. */
  readonly databaseId: string
  /** Row the action started from, when there is one (a button click, a per-row trigger). */
  readonly rowId?: string
  readonly row?: StoredRow
}

const VAR = /\{\{\s*([^{}]+?)\s*\}\}/g

/**
 * Fills `{{ Property name }}` variables in a text with the source row's values (as cell text). Unknown
 * properties and empty values become empty text.
 */
export function resolveVariables(text: string, row: StoredRow | undefined, properties: readonly Property[]): string {
  if (!row) return text.replace(VAR, '')
  return text.replace(VAR, (_, name: string) => {
    const key = name.trim().toLowerCase()
    const property =
      properties.find((p) => p.name.toLowerCase() === key) ?? properties.find((p) => p.id.toLowerCase() === key)
    if (!property) return ''
    const value = row.values[property.id]
    return value === undefined ? '' : valueToText(property, value)
  })
}

const coerce = (property: Property | undefined, value: unknown): unknown => {
  if (!property || typeof value !== 'string') return value
  switch (property.type) {
    case 'number':
    case 'unique_id': {
      const n = Number(value.replace(/,/g, ''))
      return value.trim() !== '' && !Number.isNaN(n) ? n : value
    }
    case 'checkbox':
      return /^(true|yes|1|checked|x)$/i.test(value.trim())
    case 'select':
    case 'status': {
      const option = property.config.options.find((o) => o.name.toLowerCase() === value.trim().toLowerCase())
      return option ? option.id : value
    }
    case 'multi_select': {
      const names = value.split(',').map((s) => s.trim().toLowerCase())
      const ids = property.config.options.filter((o) => names.includes(o.name.toLowerCase())).map((o) => o.id)
      return ids.length > 0 ? ids : value
    }
    default:
      return value
  }
}

const resolveValues = (
  values: Readonly<Record<string, unknown>>,
  context: ActionContext,
  sourceProperties: readonly Property[],
  targetProperties: readonly Property[],
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(values).map(([k, v]) => {
      const resolved =
        typeof v === 'string' && v.includes('{{') ? resolveVariables(v, context.row, sourceProperties) : v
      return [
        k,
        coerce(
          targetProperties.find((p) => p.id === k),
          resolved,
        ),
      ]
    }),
  )

/**
 * Runs action steps through the engine. Edit steps go to the store; page, URL and external steps go to the
 * host hooks. A failed edit stops the run and is reported; the original click or trigger is never failed by
 * an action.
 */
export async function runActionSteps(
  engine: DatabaseEngine,
  steps: readonly ActionStep[],
  context: ActionContext,
  hooks: ActionHooks = {},
  confirmMessage?: string,
): Promise<{ readonly ok: boolean; readonly error?: string }> {
  if (confirmMessage && hooks.confirm && !(await hooks.confirm(confirmMessage)))
    return { ok: false, error: 'Cancelled.' }
  const sourceDb = await engine.store.getDatabase(context.databaseId)
  const sourceProps = sourceDb?.schema.properties ?? []
  for (const step of steps) {
    if (step.do === 'editThisRow') {
      if (!context.rowId) continue
      const r = await engine.edit(context.databaseId, {
        steps: [
          { op: 'updateRow', id: context.rowId, values: resolveValues(step.values, context, sourceProps, sourceProps) },
        ],
      })
      if (!r.ok) return { ok: false, error: r.errors[0]?.message ?? 'The edit was refused.' }
    } else if (step.do === 'addRowTo') {
      const target = await engine.store.getDatabase(step.database)
      const r = await engine.edit(step.database, {
        steps: [
          { op: 'addRow', values: resolveValues(step.values, context, sourceProps, target?.schema.properties ?? []) },
        ],
      })
      if (!r.ok) return { ok: false, error: r.errors[0]?.message ?? 'The edit was refused.' }
    } else if (step.do === 'editRowsIn') {
      const target = await engine.store.getDatabase(step.database)
      const r = await engine.edit(step.database, {
        steps: [
          {
            op: 'bulkUpdate',
            ...(step.filter ? { filter: step.filter } : {}),
            values: resolveValues(step.values, context, sourceProps, target?.schema.properties ?? []),
          },
        ],
      })
      if (!r.ok) return { ok: false, error: r.errors[0]?.message ?? 'The edit was refused.' }
    } else if (step.do === 'openThisPage') {
      if (context.rowId) hooks.openPage?.(context.rowId)
    } else if (step.do === 'openUrl') {
      const resolved = resolveVariables(step.url, context.row, sourceProps).trim()
      if (!isHttpUrl(resolved)) return { ok: false, error: 'Only http and https URLs can be opened.' }
      hooks.openUrl?.(resolved)
    } else {
      await hooks.external?.(step.name, step.payload, context)
    }
  }
  return { ok: true }
}
