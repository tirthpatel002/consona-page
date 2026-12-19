import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react'
import type { JsonObject } from '../../editor/core'
import type { CustomBlockProps } from './model'

export interface CustomBlockRendererProps {
  readonly kind: string
  readonly title?: string
  readonly config: JsonObject
  readonly height?: number
  readonly editable: boolean
  readonly onUpdateConfig: (nextConfig: JsonObject) => boolean
  readonly onUpdateProps: (patch: Partial<CustomBlockProps>) => boolean
}

export type CustomBlockRenderer = (props: CustomBlockRendererProps) => ReactNode

export interface CustomBlockHost {
  readonly renderers: Readonly<Record<string, CustomBlockRenderer>>
}

const registry = new Map<string, CustomBlockRenderer>()
const listeners = new Set<() => void>()
let version = 0

function emit() {
  version += 1
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): number {
  return version
}

/**
 * Registers a trusted React renderer for a specific `customBlock` kind (e.g. `"cuboid-surface"`).
 * Returns an unregister function.
 */
export function registerCustomBlockRenderer(kind: string, renderer: CustomBlockRenderer): () => void {
  const trimmed = kind.trim()
  if (!trimmed) throw new Error('Custom block kind must be a non-empty string.')
  registry.set(trimmed, renderer)
  emit()
  return () => {
    if (registry.get(trimmed) === renderer) {
      registry.delete(trimmed)
      emit()
    }
  }
}

export function unregisterCustomBlockRenderer(kind: string): void {
  if (registry.delete(kind.trim())) emit()
}

export function getCustomBlockRenderer(kind: string): CustomBlockRenderer | null {
  return registry.get(kind) ?? null
}

export function listCustomBlockRenderers(): readonly string[] {
  return [...registry.keys()]
}

export function clearCustomBlockRenderers(): void {
  if (registry.size > 0) {
    registry.clear()
    emit()
  }
}

const CustomBlockHostContext = createContext<CustomBlockHost | null>(null)

export function CustomBlockHostProvider({
  host,
  children,
}: {
  readonly host: CustomBlockHost
  readonly children: ReactNode
}) {
  return <CustomBlockHostContext.Provider value={host}>{children}</CustomBlockHostContext.Provider>
}

export function useCustomBlockHost(): CustomBlockHost | null {
  return useContext(CustomBlockHostContext)
}

/** Resolves a registered renderer for `kind`, strictly fail-closed and immune to prototype lookup. */
export function useResolvedCustomBlockRenderer(
  kind: string,
  explicitHost?: CustomBlockHost,
): CustomBlockRenderer | null {
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const contextHost = useCustomBlockHost()
  const host = explicitHost ?? contextHost
  if (host && Object.hasOwn(host.renderers, kind)) {
    const candidate = host.renderers[kind]
    if (typeof candidate === 'function') return candidate
  }
  return registry.get(kind) ?? null
}
