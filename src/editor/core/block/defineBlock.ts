import { toJSONSchema } from 'zod/mini'
import { parse, safeParse, type $ZodError } from 'zod/v4/core'
import { isJsonObject, toJsonObject, type JsonObject } from '../json'
import { resolveBlockPresentation } from './blockPresentation'
import type { BlockDefinition, BlockModule } from './types'

const BLOCK_TYPE_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/

export function formatIssues(error: $ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.map(String).join('.') : '(root)'
    return `${path}: ${issue.message}`
  })
}

/** Turns a typed block definition into a type-erased module for the registry. */
export function defineBlock<P>(definition: BlockDefinition<P>): BlockModule {
  if (!BLOCK_TYPE_PATTERN.test(definition.type)) {
    throw new Error(`Invalid block type "${definition.type}": use letters, digits, "-" or "_"`)
  }
  const { schema, template, render, actions = [] } = definition
  const parseProps = (rawProps: unknown) => {
    const result = safeParse(schema, rawProps)
    if (!result.success) return { ok: false as const, issues: formatIssues(result.error) }
    return { ok: true as const, props: toJsonObject(result.data) }
  }

  return {
    type: definition.type,
    title: definition.title,
    description: definition.description,
    icon: definition.icon,
    keywords: definition.keywords,
    ...(definition.legacy === true ? { legacy: true } : {}),
    presentation: resolveBlockPresentation(definition.presentation),
    ops: {
      write: definition.ops?.write === true,
      ...(definition.ops?.hint !== undefined ? { hint: definition.ops.hint } : {}),
      brief(props: JsonObject) {
        if (definition.ops?.brief) {
          const parsed = safeParse(schema, props)
          if (parsed.success) return definition.ops.brief(parsed.data)
        }
        return definition.title
      },
    },
    createProps: () => toJsonObject(parse(schema, template())),
    propsJsonSchema() {
      const raw: unknown = toJSONSchema(schema)
      return isJsonObject(raw) ? raw : { type: 'object' }
    },
    parseProps,
    validate(rawProps) {
      const parsed = parseProps(rawProps)
      if (!parsed.ok) return { ok: false, issues: parsed.issues }
      const result = safeParse(schema, rawProps)
      if (!result.success) return { ok: false, issues: formatIssues(result.error) }
      const props = result.data
      return {
        ok: true,
        render: (host) =>
          render(props, {
            editable: host.editable,
            selectBlock: host.selectBlock,
            ...(host.docHeadings ? { docHeadings: host.docHeadings } : {}),
            ...(host.onDocChange ? { onDocChange: host.onDocChange } : {}),
            ...(host.insertAfter ? { insertAfter: host.insertAfter } : {}),
            update: (next) => {
              const nextParsed = safeParse(schema, next)
              if (!nextParsed.success) {
                console.warn(`[page] rejected invalid update for "${definition.type}"`, formatIssues(nextParsed.error))
                return false
              }
              host.updateProps(toJsonObject(nextParsed.data))
              return true
            },
          }),
      }
    },
    actionsFor(rawProps) {
      const result = safeParse(schema, rawProps)
      if (!result.success) return []
      const props = result.data
      return actions.map((action) => ({
        id: action.id,
        label: typeof action.label === 'function' ? action.label(props) : action.label,
        apply: () => toJsonObject(parse(schema, action.apply(props))),
        ...(action.style ? { style: true as const } : {}),
      }))
    },
  }
}
