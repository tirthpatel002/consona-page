// Pure geometry for pointer dragging of top-level and nested-container blocks.

import type { VerticalBox } from './pickBlock'

/** Built-in container block node types that accept dragged blocks dropped inside them. */
export const NESTABLE_DROP_CONTAINERS = ['toggleBlock', 'calloutBlock', 'card', 'tabPanel'] as const

export interface RectBox extends VerticalBox {
  readonly left: number
  readonly right: number
}

export interface ContainerDropChild {
  readonly pos: number
  readonly nodeSize: number
  readonly rect: RectBox
}

export interface ContainerDropCandidate {
  readonly pos: number
  readonly nodeSize: number
  readonly depth: number
  readonly rect: RectBox
  readonly innerRect: RectBox
  readonly children: readonly ContainerDropChild[]
}

export interface ContainerDropPlan {
  readonly containerPos: number
  readonly insertPos: number
  readonly rect: { readonly left: number; readonly top: number; readonly width: number; readonly height: number }
}

/** Insertion slot (0..boxes.length) for a pointer at `y`: before the first block whose midpoint is below it. */
export function dropSlot(boxes: readonly VerticalBox[], y: number): number {
  const index = boxes.findIndex((box) => y < (box.top + box.bottom) / 2)
  return index === -1 ? boxes.length : index
}

/** Y of the drop indicator for `slot`: the gap between the neighbouring blocks (or the outer edge). */
export function slotY(boxes: readonly VerticalBox[], slot: number): number | null {
  const before = boxes[slot - 1]
  const after = boxes[slot]
  if (before && after) return (before.bottom + after.top) / 2
  if (after) return after.top
  if (before) return before.bottom
  return null
}

/** True when dropping block `from` into `slot` would not change the order. */
export const isNoopMove = (from: number, slot: number): boolean => slot === from || slot === from + 1

/**
 * Resolves a drop inside the deepest matching nested container (toggleBlock, calloutBlock, card, tabPanel, etc.).
 * Leaves a thin outer top/bottom margin on each container so dragging just past its edge still drops at top level.
 */
export function planContainerDrop(
  candidates: readonly ContainerDropCandidate[],
  pointer: { readonly x: number; readonly y: number },
  dragRange: { readonly from: number; readonly to: number },
): ContainerDropPlan | null {
  const matching = candidates
    .filter((candidate) => {
      // Never drop a container inside itself or its own dragged range.
      if (candidate.pos >= dragRange.from && candidate.pos < dragRange.to) return false
      const { left, right, top, bottom } = candidate.rect
      const height = bottom - top
      if (height <= 0 || right <= left) return false
      const margin = Math.min(6, height * 0.15)
      return pointer.x >= left && pointer.x <= right && pointer.y >= top + margin && pointer.y <= bottom - margin
    })
    .sort((a, b) => {
      if (b.depth !== a.depth) return b.depth - a.depth
      const areaA = (a.rect.right - a.rect.left) * (a.rect.bottom - a.rect.top)
      const areaB = (b.rect.right - b.rect.left) * (b.rect.bottom - b.rect.top)
      return areaA - areaB
    })

  const target = matching[0]
  if (!target) return null

  const children = target.children.filter((child) => !(child.pos >= dragRange.from && child.pos < dragRange.to))
  const boxes = children.map((child) => child.rect)
  const slot = dropSlot(boxes, pointer.y)
  const last = children[children.length - 1]
  const insertPos =
    children.length === 0 ? target.pos + 1 : slot < children.length ? children[slot].pos : last.pos + last.nodeSize

  if (insertPos >= dragRange.from && insertPos <= dragRange.to) return null

  const y = slotY(boxes, slot) ?? (target.innerRect.top + target.innerRect.bottom) / 2
  const left = target.innerRect.left
  const width = Math.max(24, target.innerRect.right - target.innerRect.left)
  return {
    containerPos: target.pos,
    insertPos,
    rect: { left, top: y - 1.5, width, height: 3 },
  }
}

/** Pixels to scroll per frame: negative near the top edge, positive near the bottom, 0 elsewhere; grows with proximity. */
export function autoScrollDelta(y: number, viewportHeight: number, edge = 64, maxStep = 20): number {
  if (y < edge) return -Math.ceil((maxStep * Math.min(edge, edge - y)) / edge)
  if (y > viewportHeight - edge) return Math.ceil((maxStep * Math.min(edge, y - (viewportHeight - edge))) / edge)
  return 0
}
