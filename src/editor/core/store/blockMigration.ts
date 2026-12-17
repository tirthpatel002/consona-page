import { isJsonObject, toJsonObject, type JsonObject } from '../json'

/**
 * Legacy shapes whose whole body was one text prop, and the container node that now holds those blocks.
 * Kept here (not in a plugin) because a stored document has to be rewritten before an editor sees it.
 */
const LEGACY_BODY_TO_CONTAINER: Readonly<Record<string, string>> = {
  toggle: 'toggleBlock',
  callout: 'calloutBlock',
}

type NodeJson = {
  readonly type?: string
  readonly attrs?: Record<string, unknown>
  readonly content?: readonly unknown[]
}

const asNode = (value: unknown): NodeJson | null =>
  isJsonObject(value) ? { type: typeof value.type === 'string' ? value.type : undefined, attrs: isJsonObject(value.attrs) ? value.attrs : undefined, content: Array.isArray(value.content) ? value.content : undefined } : null

const legacyContainerFor = (node: NodeJson): string | undefined => {
  if (node.type !== 'embedBlock') return undefined
  const blockType = node.attrs?.blockType
  return typeof blockType === 'string' ? LEGACY_BODY_TO_CONTAINER[blockType] : undefined
}

const paragraphsFor = (body: string): JsonObject[] =>
  body.length === 0
    ? [{ type: 'paragraph' }]
    : body.split('\n').map((line) => ({
        type: 'paragraph',
        ...(line.length > 0 ? { content: [{ type: 'text', text: line }] } : {}),
      }))

/** Rewrites one node if it is a legacy body-in-a-prop block; otherwise returns it unchanged. */
function migrateNode(value: unknown): unknown {
  const node = asNode(value)
  if (!node) return value
  const content = node.content?.map(migrateNode)
  const rebuilt = toJsonObject({
    ...(value as JsonObject),
    ...(content !== undefined ? { content } : {}),
  })
  const containerName = legacyContainerFor(node)
  if (containerName === undefined) return rebuilt
  const props = node.attrs?.props
  const attrs = toJsonObject({ ...(node.attrs ?? {}) })
  // The container node has no block type attribute: the node name says what it is.
  delete attrs.blockType
  if (isJsonObject(props)) {
    const nextProps = { ...props }
    delete nextProps.body
    attrs.props = nextProps
  }
  const body = isJsonObject(props) && typeof props.body === 'string' ? props.body : ''
  return { type: containerName, attrs, content: paragraphsFor(body) }
}

/**
 * Moves the body of every legacy toggle and callout (one text prop) into real child blocks of the matching
 * container node. Safe to run twice: once converted, a document holds no legacy block, so a second pass
 * changes nothing. Text is kept line for line; nothing else in the document is touched.
 */
export function moveLegacyBodiesIntoContainers(doc: JsonObject): JsonObject {
  return migrateNode(doc) as JsonObject
}

/** True when the document still holds a legacy body-in-a-prop block anywhere. */
export function hasLegacyBodyBlocks(doc: JsonObject): boolean {
  let found = false
  const visit = (value: unknown): void => {
    if (found) return
    const node = asNode(value)
    if (!node) return
    if (legacyContainerFor(node) !== undefined) {
      found = true
      return
    }
    node.content?.forEach(visit)
  }
  visit(doc)
  return found
}
