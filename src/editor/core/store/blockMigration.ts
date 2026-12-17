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

/**
 * Gives a document the page-title role, and keeps it to one node at the top:
 * - no title: an empty one goes above the content, and the first block keeps its own type and text, so a
 *   heading-1 that led the page stays a heading-1 rather than being promoted into the title;
 * - the title is not first: it moves to the front, with its text;
 * - more than one: the first keeps the role, the rest become heading-1 blocks with their text intact.
 * Safe to run twice: a document that already has exactly one leading title is returned unchanged.
 */
export function normalizeDocTitles(doc: JsonObject): JsonObject {
  const content = Array.isArray(doc.content) ? doc.content : null
  if (!content) return doc
  const titles: number[] = []
  content.forEach((node, index) => {
    if (isJsonObject(node) && node.type === 'pageTitle') titles.push(index)
  })
  const leading = isJsonObject(content[0]) && content[0].type === 'pageTitle'
  if (leading && titles.length === 1) return doc
  if (titles.length === 0) return { ...doc, content: [{ type: 'pageTitle' }, ...content] }
  const [first, ...rest] = titles
  const titleNode = content[first] as JsonObject
  const next = content.map((node, index) => {
    if (index === first) return node
    if (rest.includes(index)) return { ...(node as JsonObject), type: 'heading', attrs: { level: 1 } }
    return node
  })
  const withoutTitle = next.filter((_, index) => index !== first)
  return { ...doc, content: [titleNode, ...withoutTitle] }
}

/** True when a document's first block is the page title. */
export function hasPageTitle(doc: JsonObject): boolean {
  const content = Array.isArray(doc.content) ? doc.content : null
  return content !== null && isJsonObject(content[0]) && content[0].type === 'pageTitle'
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
