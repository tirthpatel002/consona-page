import { describe, expect, it, vi } from 'vitest'
import { BlockedTarget } from './guard'
import { fetchPreview } from './fetchPreview'

const html = (body: string, status = 200, contentType = 'text/html; charset=utf-8') =>
  new Response(body, { status, headers: { 'content-type': contentType } })

const redirect = (location: string) =>
  new Response(null, { status: 302, headers: { location } })

const allow = async (url: string) => new URL(url)

describe('fetching a preview', () => {
  it('reads the page and resolves its final url', async () => {
    const fetchImpl = vi.fn(async () =>
      html('<meta property="og:title" content="Tide tables"><meta property="og:image" content="/t.jpg">'),
    )
    const result = await fetchPreview('https://harbour.example/tides', { fetchImpl, checkUrl: allow })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.preview.title).toBe('Tide tables')
    expect(result.preview.image).toBe('https://harbour.example/t.jpg')
    expect(result.preview.url).toBe('https://harbour.example/tides')
  })

  it('refuses a redirect into a private address', async () => {
    const seen: string[] = []
    const checkUrl = async (url: string) => {
      seen.push(url)
      if (new URL(url).hostname === '10.0.0.5') throw new BlockedTarget('address', 'private')
      return new URL(url)
    }
    const fetchImpl = vi.fn(async () => redirect('http://10.0.0.5/admin'))
    const result = await fetchPreview('https://harbour.example/go', { fetchImpl, checkUrl })
    expect(result).toEqual({ ok: false, reason: 'blocked' })
    // The public url was checked, the redirect target was checked again, and nothing was fetched from it.
    expect(seen).toEqual(['https://harbour.example/go', 'http://10.0.0.5/admin'])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('follows a relative redirect and keeps checking', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(redirect('/moved'))
      .mockResolvedValueOnce(html('<title>Moved page</title>'))
    const result = await fetchPreview('https://harbour.example/start', { fetchImpl, checkUrl: allow })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.preview.url).toBe('https://harbour.example/moved')
  })

  it('stops after the redirect cap', async () => {
    const fetchImpl = vi.fn(async () => redirect('https://harbour.example/again'))
    const result = await fetchPreview('https://harbour.example/loop', { fetchImpl, checkUrl: allow, maxRedirects: 2 })
    expect(result).toEqual({ ok: false, reason: 'redirects' })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it('refuses a body that is not html', async () => {
    const fetchImpl = vi.fn(async () => html('{"a":1}', 200, 'application/json'))
    expect(await fetchPreview('https://harbour.example/api', { fetchImpl, checkUrl: allow })).toEqual({
      ok: false,
      reason: 'not-html',
    })
  })

  it('refuses a page that is too large rather than truncating it', async () => {
    const fetchImpl = vi.fn(async () => html('x'.repeat(2048)))
    const result = await fetchPreview('https://harbour.example/big', { fetchImpl, checkUrl: allow, maxBytes: 1024 })
    expect(result).toEqual({ ok: false, reason: 'too-large' })
  })

  it('reports an http error', async () => {
    const fetchImpl = vi.fn(async () => html('nope', 404))
    expect(await fetchPreview('https://harbour.example/missing', { fetchImpl, checkUrl: allow })).toEqual({
      ok: false,
      reason: 'http',
    })
  })

  it('gives up on a slow server', async () => {
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        }),
    ) as unknown as typeof fetch
    const result = await fetchPreview('https://harbour.example/slow', { fetchImpl, checkUrl: allow, timeoutMs: 30 })
    expect(result).toEqual({ ok: false, reason: 'timeout' })
  })

  it('refuses before fetching when the target is blocked', async () => {
    const fetchImpl = vi.fn()
    const result = await fetchPreview('http://127.0.0.1/', { fetchImpl: fetchImpl as unknown as typeof fetch })
    expect(result).toEqual({ ok: false, reason: 'blocked' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('reading only the head', () => {
  it('stops at the end of the head instead of downloading a whole page', async () => {
    const head = '<html><head><meta property="og:title" content="Big page"></head>'
    const body = 'x'.repeat(200_000)
    const fetchImpl = vi.fn(
      async () => new Response(head + `<body>${body}</body>`, { headers: { 'content-type': 'text/html' } }),
    )
    const result = await fetchPreview('https://harbour.example/big', { fetchImpl, checkUrl: async (u) => new URL(u) })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.preview.title).toBe('Big page')
  })

  it('still refuses a body with no head end that runs past the cap', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('x'.repeat(4096), { headers: { 'content-type': 'text/html' } }),
    )
    const result = await fetchPreview('https://harbour.example/stream', {
      fetchImpl,
      checkUrl: async (u) => new URL(u),
      maxBytes: 1024,
    })
    expect(result).toEqual({ ok: false, reason: 'too-large' })
  })
})
