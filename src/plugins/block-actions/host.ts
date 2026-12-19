import type { JSONContent } from '@tiptap/core'

export interface TurnIntoPageInput {
  readonly title: string
  readonly content: JSONContent
  readonly parentPageId: string | null
}

export interface BlockActionsHost {
  /** Notifies the user (e.g. toast when copying a block link or turning a block into a page). */
  readonly onNotify?: (message: string, tone?: 'info' | 'error') => void
  /** Returns the current page id so "Turn into page" creates a child under it. */
  readonly getCurrentPageId?: () => string | null
  /** Creates a child page from the given block and returns the new page id, or null on failure. */
  readonly turnIntoPage?: (input: TurnIntoPageInput) => Promise<string | null>
  /** Optional custom clipboard writer (defaults to `navigator.clipboard.writeText`). */
  readonly copyText?: (text: string) => Promise<boolean>
}

let activeHost: BlockActionsHost | null = null

/** Attaches host callbacks for block actions; returns a cleanup function that restores the previous host. */
export function setBlockActionsHost(host: BlockActionsHost | null): () => void {
  const previous = activeHost
  activeHost = host
  return () => {
    if (activeHost === host) activeHost = previous
  }
}

export function getBlockActionsHost(): BlockActionsHost | null {
  return activeHost
}

export const blockLinkHash = (blockId: string): string => `#block-${blockId}`

/** Copies `#block-<blockId>` to the clipboard and notifies via the host callback. */
export async function copyBlockLink(blockId: string): Promise<string | null> {
  const hash = blockLinkHash(blockId)
  const host = activeHost
  try {
    let copied = false
    if (host?.copyText) {
      copied = await host.copyText(hash)
    } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(hash)
      copied = true
    }
    if (copied) {
      host?.onNotify?.('Link to block copied')
      return hash
    }
    host?.onNotify?.('Could not copy link to clipboard', 'error')
    return null
  } catch {
    host?.onNotify?.('Could not copy link to clipboard', 'error')
    return null
  }
}
