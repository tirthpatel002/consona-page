import type { ContainerBlock } from '../block/containerBlock'
import { turnIntoContainer } from '../block/turnInto'
import type { PagePlugin } from './types'

/** Convenience: a plugin that contributes exactly one container block (its node, its children addressing). */
export function containerPlugin(
  block: ContainerBlock,
  extra: Omit<PagePlugin, 'id' | 'containers' | 'extensions'> = {},
): PagePlugin {
  return {
    id: `container:${block.type}`,
    containers: [block],
    extensions: [block.node, block.nested],
    turnInto: [turnIntoContainer(block)],
    ...extra,
  }
}
