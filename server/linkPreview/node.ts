import type { IncomingMessage, ServerResponse } from 'node:http'
import { createLinkPreviewRoute, type LinkPreviewRoute } from './handler.ts'
import type { FetchPreviewOptions } from './fetchPreview.ts'
import { createLinkPreviewImageRoute } from './imageRoute.ts'
import type { FetchImageOptions } from './image.ts'

/** Where the app calls the route. The card uses the same path, so a backend only has to serve it. */
export const LINK_PREVIEW_PATH = '/api/link-preview'

/** The icon and image proxy: the browser asks here, never the bookmarked site. */
export const LINK_PREVIEW_IMAGE_PATH = '/api/link-preview/image'

const send = (res: ServerResponse, status: number, payload: unknown): void => {
  if (res.writableEnded) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', status >= 200 && status < 300 ? 'public, max-age=300' : 'no-store')
  res.end(JSON.stringify(payload))
}

const parseAskedUrl = (rawUrl: string | undefined): string | null | 'invalid' => {
  try {
    return new URL(rawUrl ?? '/', 'http://server.invalid').searchParams.get('url')
  } catch {
    return 'invalid'
  }
}

/** A plain Node request handler for the route: no framework, mountable under any server. */
export function createLinkPreviewRequestHandler(
  options: FetchPreviewOptions = {},
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const route = createLinkPreviewRoute(options)
  return async (req, res) => {
    try {
      if ((req.method ?? 'GET') !== 'GET') {
        send(res, 405, { ok: false, reason: 'method' })
        return
      }
      const asked = parseAskedUrl(req.url)
      if (!asked || asked === 'invalid') {
        send(res, 400, { ok: false, reason: 'url' })
        return
      }
      send(res, 200, await route(asked))
    } catch {
      send(res, 500, { ok: false, reason: 'internal' })
    }
  }
}

/** A plain Node handler for the image route: the bytes go out with their own type and a cache header. */
export function createLinkPreviewImageRequestHandler(
  options: FetchImageOptions = {},
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const route = createLinkPreviewImageRoute(options)
  return async (req, res) => {
    try {
      if ((req.method ?? 'GET') !== 'GET') {
        send(res, 405, { ok: false, reason: 'method' })
        return
      }
      const asked = parseAskedUrl(req.url)
      if (!asked || asked === 'invalid') {
        send(res, 400, { ok: false, reason: 'url' })
        return
      }
      const result = await route(asked)
      if (!result.ok) {
        // A refusal is a 404 to the page: the card draws its placeholder instead of a broken image.
        send(res, result.reason === 'blocked' ? 403 : 404, { ok: false, reason: result.reason })
        return
      }
      if (res.writableEnded) return
      res.statusCode = 200
      res.setHeader('content-type', result.contentType)
      res.setHeader('cache-control', 'public, max-age=3600')
      res.setHeader('x-content-type-options', 'nosniff')
      res.end(Buffer.from(result.bytes))
    } catch {
      send(res, 500, { ok: false, reason: 'internal' })
    }
  }
}

/** Vite plugin that serves the routes during `npm run dev`, so the card works without a separate server. */
export function linkPreviewPlugin(options: FetchPreviewOptions & FetchImageOptions = {}) {
  const handler = createLinkPreviewRequestHandler(options)
  const imageHandler = createLinkPreviewImageRequestHandler(options)
  return {
    name: 'link-preview-route',
    configureServer(server: {
      middlewares: {
        use: (path: string, fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void
      }
    }) {
      // The image path is longer, so it is mounted first or the page route would swallow it.
      server.middlewares.use(LINK_PREVIEW_IMAGE_PATH, (req, res, next) => {
        if (!req.url?.startsWith('/?')) {
          next()
          return
        }
        void imageHandler(req, res).catch(() => {
          send(res, 500, { ok: false, reason: 'internal' })
        })
      })
      server.middlewares.use(LINK_PREVIEW_PATH, (req, res, next) => {
        if (!req.url?.startsWith('/?') && req.url !== '/') {
          next()
          return
        }
        void handler(req, res).catch(() => {
          send(res, 500, { ok: false, reason: 'internal' })
        })
      })
    },
  }
}

export type { LinkPreviewRoute }
