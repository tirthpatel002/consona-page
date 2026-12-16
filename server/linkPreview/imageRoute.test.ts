import { describe, expect, it, vi } from 'vitest'
import { BlockedTarget } from './guard'
import { fetchImage } from './image'
import { createLinkPreviewImageRoute } from './imageRoute'

const png = () => new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'content-type': 'image/png' } })

describe('image route', () => {
  it('returns image bytes with their type', async () => {
    const result = await fetchImage('https://harbour.example/icon.png', {
      fetchImpl: vi.fn(async () => png()),
      checkUrl: async (u) => new URL(u),
    })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.contentType).toBe('image/png')
  })

  it('refuses a redirect into a private address', async () => {
    const seen: string[] = []
    const checkUrl = async (url: string) => {
      seen.push(url)
      if (new URL(url).hostname === '10.0.0.5') throw new BlockedTarget('address', 'private')
      return new URL(url)
    }
    const fetchImpl = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://10.0.0.5/secret.png' } }))
    const result = await fetchImage('https://harbour.example/icon.png', { fetchImpl, checkUrl })
    expect(result).toEqual({ ok: false, reason: 'blocked' })
    expect(seen).toEqual(['https://harbour.example/icon.png', 'http://10.0.0.5/secret.png'])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('refuses markup and oversized images', async () => {
    const html = new Response('<svg onload="alert(1)"></svg>', { headers: { 'content-type': 'image/svg+xml' } })
    expect(
      await fetchImage('https://harbour.example/icon.svg', { fetchImpl: vi.fn(async () => html), checkUrl: async (u) => new URL(u) }),
    ).toEqual({ ok: false, reason: 'not-image' })
    const big = new Response(new Uint8Array(4096), { headers: { 'content-type': 'image/png' } })
    expect(
      await fetchImage('https://harbour.example/big.png', {
        fetchImpl: vi.fn(async () => big),
        checkUrl: async (u) => new URL(u),
        maxBytes: 1024,
      }),
    ).toEqual({ ok: false, reason: 'too-large' })
  })

  it('caches a fetched image', async () => {
    const fetchImpl = vi.fn(async () => png())
    const route = createLinkPreviewImageRoute({ fetchImpl, checkUrl: async (u) => new URL(u) })
    await route('https://harbour.example/icon.png')
    await route('https://harbour.example/icon.png')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})
