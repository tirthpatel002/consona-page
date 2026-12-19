import type { PageListRegistry } from '../../editor/core'

export interface BreadcrumbPageNode {
  readonly id: string
  readonly title: string
}

export interface BreadcrumbHost {
  /** Returns the currently active page id, or null when standalone. */
  readonly getCurrentPageId: () => string | null
  /** Optional workspace PageListRegistry used to resolve live ancestor chains. */
  readonly registry?: PageListRegistry
  /** Custom path resolver (takes precedence over `registry` when provided). */
  readonly resolvePath?: (pageId: string) => Promise<readonly BreadcrumbPageNode[]>
  /** Called when the user clicks an ancestor crumb in the trail. */
  readonly onNavigate?: (pageId: string) => void
  /** Optional subscription invoked when the page tree or active page changes. */
  readonly subscribe?: (listener: () => void) => () => void
}

let activeHost: BreadcrumbHost | null = null
let hostTick = 0
const listeners = new Set<() => void>()

function emit(): void {
  hostTick += 1
  for (const listener of listeners) listener()
}

/** Attaches a workspace hierarchy host for `Breadcrumb` blocks; returns a cleanup restoring the previous host. */
export function setBreadcrumbHost(host: BreadcrumbHost | null): () => void {
  const previous = activeHost
  activeHost = host
  emit()
  return () => {
    if (activeHost === host) {
      activeHost = previous
      emit()
    }
  }
}

export function getBreadcrumbHost(): BreadcrumbHost | null {
  return activeHost
}

export function getBreadcrumbHostTick(): number {
  return hostTick
}

/** Signals mounted Breadcrumb blocks to re-resolve their workspace path (e.g. after rename/move/navigation). */
export function notifyBreadcrumbChanged(): void {
  emit()
}

export function subscribeBreadcrumbHost(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Resolves the ancestor chain + current page (`Root / Parent / Current`) from a `BreadcrumbHost`, or null when unavailable. */
export async function resolveWorkspaceBreadcrumb(host: BreadcrumbHost): Promise<readonly BreadcrumbPageNode[] | null> {
  const pageId = host.getCurrentPageId()
  if (!pageId) return null
  try {
    if (host.resolvePath) {
      const resolved = await host.resolvePath(pageId)
      return resolved.length > 0 ? resolved : null
    }
    if (host.registry) {
      const current = await host.registry.get(pageId)
      if (!current) return null
      const ancestors = await host.registry.path(pageId)
      return [...ancestors, current].map((record) => ({
        id: record.id,
        title: record.title || 'Untitled',
      }))
    }
    return null
  } catch {
    return null
  }
}
