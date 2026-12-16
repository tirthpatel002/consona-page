import type { IncomingMessage, ServerResponse } from 'node:http'
import { createLinkPreviewRoute, type LinkPreviewRoute } from './handler'
import type { FetchPreviewOptions } from './fetchPreview'

/** Where the app calls the route. The card uses the same path, so a backend only has to serve it. */
export const LINK_PREVIEW_PATH = '/api/link-preview'

const send = (res: ServerResponse, status: number, payload: unknown): void => {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'public, max-age=300')
  res.end(JSON.stringify(payload))
}

/** A plain Node request handler for the route: no framework, mountable under any server. */
export function createLinkPreviewRequestHandler(
  options: FetchPreviewOptions = {},
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const route = createLinkPreviewRoute(options)
  return async (req, res) => {
    if ((req.method ?? 'GET') !== 'GET') {
      send(res, 405, { ok: false, reason: 'method' })
      return
    }
    const asked = new URL(req.url ?? '/', 'http://server.invalid').searchParams.get('url')
    if (!asked) {
      send(res, 400, { ok: false, reason: 'url' })
      return
    }
    send(res, 200, await route(asked))
  }
}

/** Vite plugin that serves the route during `npm run dev`, so the card works without a separate server. */
export function linkPreviewPlugin(options: FetchPreviewOptions = {}) {
  const handler = createLinkPreviewRequestHandler(options)
  return {
    name: 'link-preview-route',
    configureServer(server: { middlewares: { use: (path: string, fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void } }) {
      server.middlewares.use(LINK_PREVIEW_PATH, (req, res, next) => {
        if (!req.url?.startsWith('/?') && req.url !== '/' && !req.url?.startsWith('/?')) {
          next()
          return
        }
        void handler(req, res)
      })
    },
  }
}

export type { LinkPreviewRoute }
