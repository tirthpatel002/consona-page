import { TURN_INTO_SECTION } from '../block/turnInto'
import type { BlockAction, BlockActionSwatch, BlockTarget, ResolvedPropsAction } from '../block/types'

/** Section name whose actions collapse into the "Color" flyout submenu. */
export const COLOR_SECTION = 'Color'

export interface BlockMenuItem {
  readonly id: string
  readonly label: string
  readonly danger?: boolean
  readonly shortcut?: string
  readonly keywords?: readonly string[]
  readonly swatch?: BlockActionSwatch
  readonly select: () => void
  /** Nested choices (e.g. Turn into, Color); shown in a flyout, not inline in the parent menu. */
  readonly submenu?: readonly BlockMenuItem[]
}

export interface BlockMenuSection {
  readonly id: string
  readonly label?: string
  readonly items: readonly BlockMenuItem[]
}

export interface ComposeBlockMenuInput {
  readonly target: BlockTarget
  /** Title of the registered block (embeds), used to label its own props actions. */
  readonly blockTitle?: string
  /** The block's own props actions (embeds), shown first. */
  readonly propsActions: readonly ResolvedPropsAction[]
  /** Registry block actions; filtered by `appliesTo(target)`, grouped by `section` in first-seen order, danger last. */
  readonly blockActions: readonly BlockAction[]
  readonly applyProps: (action: ResolvedPropsAction) => void
  readonly runAction: (action: BlockAction) => void
}

const STYLES_LABEL = 'Styles'

/** One "Styles" row with a hover flyout when a block has several variants; a lone variant stays a row. */
const stylesSection = (styles: readonly BlockMenuItem[]): BlockMenuSection | null => {
  if (styles.length > 1) {
    return {
      id: 'styles',
      items: [{ id: 'styles', label: STYLES_LABEL, select: () => undefined, submenu: styles }],
    }
  }
  const only = styles[0]
  return only ? { id: 'styles', items: [only] } : null
}

/** Builds the block (handle) menu for any top-level block from the registry. Pure. */
export function composeBlockMenu(input: ComposeBlockMenuInput): BlockMenuSection[] {
  const { target, blockTitle, propsActions, blockActions, applyProps, runAction } = input
  const sections: BlockMenuSection[] = []
  const styles: BlockMenuItem[] = []
  const ownProps = propsActions.filter((action) => !action.style)
  for (const action of propsActions) {
    if (!action.style) continue
    styles.push({ id: action.id, label: action.label, select: () => applyProps(action) })
  }
  if (ownProps.length > 0) {
    sections.push({
      id: 'props',
      label: blockTitle,
      items: ownProps.map((action) => ({ id: action.id, label: action.label, select: () => applyProps(action) })),
    })
  }
  const groups = new Map<string, BlockMenuItem[]>()
  const turnInto: BlockMenuItem[] = []
  const colors: BlockMenuItem[] = []
  for (const action of blockActions) {
    if (action.appliesTo && !action.appliesTo(target)) continue
    const item: BlockMenuItem = {
      id: action.id,
      label: action.label,
      danger: action.danger,
      ...(action.shortcut !== undefined ? { shortcut: action.shortcut } : {}),
      ...(action.keywords !== undefined ? { keywords: action.keywords } : {}),
      ...(action.swatch !== undefined ? { swatch: action.swatch } : {}),
      select: () => runAction(action),
    }
    if (action.style) {
      styles.push(item)
      continue
    }
    if (action.section === TURN_INTO_SECTION) {
      turnInto.push(item)
      continue
    }
    if (action.section === COLOR_SECTION) {
      colors.push(item)
      continue
    }
    const key = action.section ?? ''
    const items = groups.get(key) ?? []
    items.push(item)
    groups.set(key, items)
  }
  if (turnInto.length > 0) {
    sections.push({
      id: 'turn-into',
      items: [
        {
          id: 'turn-into',
          label: TURN_INTO_SECTION,
          keywords: ['turn', 'convert', 'change', 'transform'],
          select: () => undefined,
          submenu: turnInto,
        },
      ],
    })
  }
  if (colors.length > 0) {
    sections.push({
      id: 'color',
      items: [
        {
          id: 'color',
          label: COLOR_SECTION,
          keywords: ['color', 'colour', 'text', 'background', 'highlight', 'tint'],
          select: () => undefined,
          submenu: colors,
        },
      ],
    })
  }
  const styleSection = stylesSection(styles)
  if (styleSection) sections.push(styleSection)
  for (const [label, items] of groups) {
    // Destructive items (Delete) always close their group, whatever the plugin order.
    const ordered = [...items.filter((item) => !item.danger), ...items.filter((item) => item.danger)]
    sections.push({ id: label === '' ? 'actions' : `section:${label}`, label: label || undefined, items: ordered })
  }
  return sections
}

function itemMatches(item: BlockMenuItem, q: string): boolean {
  if (item.label.toLowerCase().includes(q)) return true
  if (item.id.toLowerCase().includes(q)) return true
  if (item.keywords?.some((kw) => kw.toLowerCase().includes(q))) return true
  return false
}

/**
 * Filters handle-menu sections for the quick-search box. Matches top-level items (label/id/keywords)
 * and lifts matching submenu items directly into the filtered list when the user searches for a nested
 * choice (e.g. "blue" or "heading"). Pure.
 */
export function filterBlockMenuSections(sections: readonly BlockMenuSection[], query: string): BlockMenuSection[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...sections]
  const out: BlockMenuSection[] = []
  for (const section of sections) {
    const matchedItems: BlockMenuItem[] = []
    for (const item of section.items) {
      if (item.submenu && item.submenu.length > 0) {
        const directMatch = itemMatches(item, q)
        const matchingChildren = item.submenu.filter((sub) => itemMatches(sub, q))
        if (matchingChildren.length > 0 && !directMatch) {
          out.push({ id: `filtered:${item.id}`, label: item.label, items: matchingChildren })
        } else if (directMatch) {
          matchedItems.push(matchingChildren.length > 0 ? { ...item, submenu: matchingChildren } : item)
        }
      } else if (itemMatches(item, q)) {
        matchedItems.push(item)
      }
    }
    if (matchedItems.length > 0) {
      out.push({ ...section, items: matchedItems })
    }
  }
  return out
}
