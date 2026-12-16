import { describe, expect, it, vi } from 'vitest'
import { createPreviewCache } from './cache'
import { createLinkPreviewRoute } from './handler'

const page = () => new Response('<meta property="og:title" content="Tide tables">', { headers: { 'content-type': 'text/html' } })

describe('preview route', () => {
  it('answers with the page preview as json-shaped data', async () => {
    const route = createLinkPreviewRoute({
      fetchImpl: vi.fn(async () => page()),
      checkUrl: async (url) => new URL(url),
    })
    const answer = await route('https://harbour.example/tides')
    expect(answer.ok).toBe(true)
    expect(answer.title).toBe('Tide tables')
    expect(answer.siteName).toBe('harbour.example')
  })

  it('fetches a page once and answers from the cache after that', async () => {
    const fetchImpl = vi.fn(async () => page())
    const route = createLinkPreviewRoute({ fetchImpl, checkUrl: async (url) => new URL(url) })
    await route('https://harbour.example/tides')
    await route('https://harbour.example/tides')
    await route('https://harbour.example/tides#section')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('degrades to the domain with a reason when the fetch fails', async () => {
    const route = createLinkPreviewRoute({
      fetchImpl: vi.fn(async () => new Response('no', { status: 500 })),
      checkUrl: async (url) => new URL(url),
    })
    const answer = await route('https://harbour.example/down')
    expect(answer).toMatchObject({ ok: false, reason: 'http', url: 'https://harbour.example/down' })
  })

  it('refuses a private target without fetching', async () => {
    const fetchImpl = vi.fn()
    const route = createLinkPreviewRoute({ fetchImpl: fetchImpl as unknown as typeof fetch })
    const answer = await route('http://10.0.0.5/secret')
    expect(answer).toMatchObject({ ok: false, reason: 'blocked' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('preview cache', () => {
  it('expires entries after the ttl', () => {
    const cache = createPreviewCache({ ttlMs: 1000, failureTtlMs: 10 })
    cache.set('https://a.example/', { ok: true, preview: { url: 'https://a.example/' } }, 0)
    expect(cache.get('https://a.example/', 500)).toBeDefined()
    expect(cache.get('https://a.example/', 1001)).toBeUndefined()
  })

  it('forgets a failure sooner than a success', () => {
    const cache = createPreviewCache({ ttlMs: 10_000, failureTtlMs: 100 })
    cache.set('https://b.example/', { ok: false, reason: 'timeout' }, 0)
    expect(cache.get('https://b.example/', 50)).toBeDefined()
    expect(cache.get('https://b.example/', 150)).toBeUndefined()
  })
})
