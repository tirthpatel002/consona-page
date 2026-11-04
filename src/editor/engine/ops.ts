import type { BlockModule } from '../core/block/types'
import type { JsonObject, JsonValue } from '../core/json'
import { isJsonObject } from '../core/json'
import type { EditRequest, Step as EngineStep } from './engine'

/** Short model-facing steps (token-cheap). Host maps via `toEngine`. */
export type OpsStep =
  | { readonly md: string; readonly to: string }
  | { readonly add: string; readonly text: string }
  | { readonly set: string; readonly props: JsonObject }
  | { readonly embed: string; readonly type: string; readonly props?: JsonObject }
  | { readonly del: string }
  | { readonly move: string; readonly after: string }

export type Edit = {
  readonly rev?: string
  readonly rid?: string
  readonly steps: readonly OpsStep[]
}

export type CapsBlock = {
  readonly type: string
  readonly title: string
  readonly description?: string
  readonly write: boolean
  readonly hint?: string
  readonly props: JsonObject
  readonly template: JsonObject
}

export type Caps = {
  readonly steps: readonly ['md', 'add', 'set', 'embed', 'del', 'move']
  readonly text: {
    readonly markdown: true
    readonly note: string
  }
  readonly blocks: readonly CapsBlock[]
}

const STEP_KEYS = ['md', 'add', 'set', 'embed', 'del', 'move'] as const

/** Derived catalog from the same registry the editor uses. Never hand-maintained. */
export function caps(blocks: ReadonlyMap<string, BlockModule> | Iterable<BlockModule>): Caps {
  const list = blocks instanceof Map ? [...blocks.values()] : [...blocks]
  return {
    steps: STEP_KEYS,
    text: {
      markdown: true,
      note: 'Text spine uses Markdown as transport; the page stores heading/paragraph/list nodes, not a .md file.',
    },
    blocks: list.map((block) => ({
      type: block.type,
      title: block.title,
      ...(block.description !== undefined ? { description: block.description } : {}),
      write: block.ops.write,
      ...(block.ops.hint !== undefined ? { hint: block.ops.hint } : {}),
      props: block.propsJsonSchema(),
      template: block.createProps(),
    })),
  }
}

export type ToEngineResult =
  | { readonly ok: true; readonly request: EditRequest }
  | { readonly ok: false; readonly message: string }

/**
 * Flatten `{ set: id, variant: "warning" }` style patches into `{ set, props }`.
 * Reserved keys are never treated as prop fields.
 */
export function normalizeOpsStep(raw: unknown): OpsStep | null {
  if (!isJsonObject(raw)) return null
  if (typeof raw.md === 'string' && typeof raw.to === 'string') return { md: raw.md, to: raw.to }
  if (typeof raw.add === 'string' && typeof raw.text === 'string') return { add: raw.add, text: raw.text }
  if (typeof raw.del === 'string') return { del: raw.del }
  if (typeof raw.move === 'string' && typeof raw.after === 'string') return { move: raw.move, after: raw.after }
  if (typeof raw.embed === 'string' && typeof raw.type === 'string') {
    return {
      embed: raw.embed,
      type: raw.type,
      ...(isJsonObject(raw.props) ? { props: raw.props } : {}),
    }
  }
  if (typeof raw.set === 'string') {
    if (isJsonObject(raw.props)) return { set: raw.set, props: raw.props }
    const props: JsonObject = {}
    for (const [key, value] of Object.entries(raw)) {
      if (key === 'set' || key === 'props') continue
      if (STEP_KEYS.includes(key as (typeof STEP_KEYS)[number])) continue
      props[key] = value as JsonValue
    }
    if (Object.keys(props).length === 0) return null
    return { set: raw.set, props }
  }
  return null
}

export function toEngine(
  edit: Edit | readonly OpsStep[] | readonly unknown[],
  options: { readonly rev: string; readonly rid: string },
): ToEngineResult {
  const isEdit = (value: unknown): value is Edit =>
    typeof value === 'object' && value !== null && !Array.isArray(value) && Array.isArray((value as Edit).steps)
  const stepsIn: readonly unknown[] = isEdit(edit) ? edit.steps : edit
  const rev = isEdit(edit) ? (edit.rev ?? options.rev) : options.rev
  const rid = isEdit(edit) ? (edit.rid ?? options.rid) : options.rid
  if (typeof rev !== 'string' || rev === '' || typeof rid !== 'string' || rid === '') {
    return { ok: false, message: 'edit requires rev and rid (host may supply them).' }
  }
  const engineSteps: EngineStep[] = []
  for (const raw of stepsIn) {
    const step = normalizeOpsStep(raw)
    if (!step) return { ok: false, message: 'Unrecognized or empty step.' }
    if ('md' in step) engineSteps.push({ op: 'replaceMarkdown', id: step.md, text: step.to })
    else if ('add' in step) engineSteps.push({ op: 'insertMarkdownAfter', id: step.add, text: step.text })
    else if ('set' in step) engineSteps.push({ op: 'updateEmbed', id: step.set, props: step.props })
    else if ('embed' in step)
      engineSteps.push({
        op: 'insertEmbedAfter',
        id: step.embed,
        type: step.type,
        ...(step.props ? { props: step.props } : {}),
      })
    else if ('del' in step) engineSteps.push({ op: 'delete', id: step.del })
    else if ('move' in step) engineSteps.push({ op: 'moveAfter', id: step.move, after: step.after })
  }
  return { ok: true, request: { baseRevision: rev, requestId: rid, steps: engineSteps } }
}

/** JSON Schema for one LLM tool that applies page edits (block enums filled from caps). */
export function editSchema(writableTypes: readonly string[] = []): JsonObject {
  const embedType: JsonObject =
    writableTypes.length > 0
      ? { type: 'string', enum: [...writableTypes] }
      : { type: 'string', minLength: 1 }
  const schema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'page.edit',
    type: 'object',
    required: ['steps'],
    additionalProperties: false,
    properties: {
      rev: { type: 'string', description: 'Base revision; host may inject.' },
      rid: { type: 'string', description: 'Idempotency key; host may inject.' },
      steps: {
        type: 'array',
        minItems: 1,
        maxItems: 200,
        items: {
          oneOf: [
            {
              type: 'object',
              required: ['md', 'to'],
              additionalProperties: false,
              properties: { md: { type: 'string' }, to: { type: 'string' } },
            },
            {
              type: 'object',
              required: ['add', 'text'],
              additionalProperties: false,
              properties: { add: { type: 'string' }, text: { type: 'string' } },
            },
            {
              type: 'object',
              required: ['set'],
              properties: { set: { type: 'string' }, props: { type: 'object' } },
            },
            {
              type: 'object',
              required: ['embed', 'type'],
              additionalProperties: false,
              properties: {
                embed: { type: 'string' },
                type: embedType,
                props: { type: 'object' },
              },
            },
            {
              type: 'object',
              required: ['del'],
              additionalProperties: false,
              properties: { del: { type: 'string' } },
            },
            {
              type: 'object',
              required: ['move', 'after'],
              additionalProperties: false,
              properties: { move: { type: 'string' }, after: { type: 'string' } },
            },
          ],
        },
      },
    },
  }
  return JSON.parse(JSON.stringify(schema)) as JsonObject
}
