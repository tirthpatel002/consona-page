# Link previews (`server/linkPreview`)

A bookmark block shows the page's title, description and icon. Those are read by the **server**, once per URL, so the reader's browser never talks to the bookmarked site and a refusal is enforced where it can be.

## The route

`GET /api/link-preview?url=<encoded url>` answers JSON:

```json
{
  "ok": true,
  "url": "https://www.wikipedia.org/",
  "title": "Wikipedia, the free encyclopedia",
  "description": "Wikipedia is a free online encyclopedia…",
  "icon": "https://www.wikipedia.org/static/apple-touch-icon.png",
  "image": "https://www.wikipedia.org/portal/wikipedia.org/assets/img/…",
  "siteName": "Wikipedia"
}
```

When there is no preview it answers `{ "ok": false, "url": "…", "reason": "blocked" }` and the card falls back to the domain alone. Reasons: `blocked`, `dns`, `timeout`, `http`, `not-html`, `too-large`, `redirects`, `network`.

## Mounting it

The work is framework free; pick the shape your backend needs.

```ts
// Plain Node http (or anything that hands you req/res)
import { createLinkPreviewRequestHandler } from './server/linkPreview/node.ts'
const handle = createLinkPreviewRequestHandler()
http.createServer((req, res) => {
  if (req.url?.startsWith('/api/link-preview')) void handle(req, res)
  else /* your app */
})
```

```ts
// Inside another framework: call the route directly
import { createLinkPreviewRoute } from './server/linkPreview/handler.ts'
const preview = createLinkPreviewRoute()
const answer = await preview('https://www.wikipedia.org/') // the JSON above, as an object
```

`npm run dev` already serves it: `vite.config.ts` mounts `linkPreviewPlugin()`, so the card works in development with no second process. The browser calls the path in `LINK_PREVIEW_ROUTE` (`src/plugins/media/linkPreviewClient.ts`); point that at your backend's origin if it lives elsewhere.

## What it refuses

Checked before the first request **and again after every redirect**, so a public host cannot bounce the server inward:

| Case                                            | Refused because                    |
| ----------------------------------------------- | ---------------------------------- |
| `ftp:`, `file:`, `javascript:`                  | only `http` and `https`            |
| `https://user:pw@host/`                         | credentials in the URL             |
| `https://host:8080/`                            | only the default ports             |
| `http://127.0.0.1/`, `http://[::1]/`            | loopback                           |
| `http://169.254.169.254/`                       | link-local (cloud metadata)        |
| `http://10.0.0.5/`, `http://192.168.0.1/`       | private                            |
| `http://100.64.0.1/`                            | carrier-grade NAT                  |
| `http://0.0.0.0/`, `224.0.0.0/4`, `240.0.0.0/4` | unspecified, multicast, reserved   |
| `http://[fc00::1]/`, `http://[fe80::1]/`        | unique-local, link-local IPv6      |
| `http://[::ffff:127.0.0.1]/`                    | IPv4-mapped loopback               |
| a public name that resolves to any of the above | the address its DNS answer carries |

Also capped: five redirects, an eight second timeout, `text/html` only, and a 2 MB body ceiling. Reading stops at `</head>`, because a preview only needs the head.

## Parsing

`og:title`, `og:description`, `og:image`, `og:site_name`, then `twitter:*`, then the plain `<title>` and `<meta name="description">`. The icon comes from `<link rel="…icon…">`, falling back to `/favicon.ico`. Relative icon and image URLs are resolved against the page's **final** URL, after redirects.

## Caching

`createPreviewCache()` keeps a page for thirty minutes and a failure for one, keyed by URL with the fragment dropped. Pass your own with `createLinkPreviewRoute({ cache })` if the backend has a shared cache.

## Tests

- `server/linkPreview/*.test.ts` — the guard (every case in the table, plus a redirect into a private address), the parser, the fetch caps, the cache and the route.
- `e2e/linkPreview.e2e.mjs` — `npm run test:e2e:link-preview`: the route for a real page, a refused target and a bad host, then the three cards in the page.
