import { describe, expect, it, vi } from 'vitest'
import { LINK_PREVIEW_ROUTE, previewAttrs, requestLinkPreview } from './linkPreviewClient'

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('link preview client', () => {
  it('asks the route with the url encoded', async () => {
    const fetchImpl = vi.fn(async () => answer({ ok: true, url: 'https://harbour.example/a b', title: 'Tides' }))
    const result = await requestLinkPreview('https://harbour.example/a b', { fetchImpl })
    expect(fetchImpl).toHaveBeenCalledWith(
      `${LINK_PREVIEW_ROUTE}?url=${encodeURIComponent('https://harbour.example/a b')}`,
      expect.anything(),
    )
    expect(result.ok).toBe(true)
    expect(result.title).toBe('Tides')
  })

  it('turns a refused target into a reason, not a throw', async () => {
    const fetchImpl = vi.fn(async () => answer({ ok: false, url: 'http://10.0.0.5/', reason: 'blocked' }))
    await expect(requestLinkPreview('http://10.0.0.5/', { fetchImpl })).resolves.toMatchObject({
      ok: false,
      reason: 'blocked',
    })
  })

  it('survives a server that is not there', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNREFUSED')
    })
    await expect(requestLinkPreview('https://harbour.example/', { fetchImpl })).resolves.toMatchObject({
      ok: false,
      reason: 'network',
    })
  })

  it('survives a non-200 and a body that is not a preview', async () => {
    expect(
      await requestLinkPreview('https://a.example/', { fetchImpl: vi.fn(async () => answer({}, 500)) }),
    ).toMatchObject({
      ok: false,
      reason: 'http',
    })
    expect(
      await requestLinkPreview('https://a.example/', { fetchImpl: vi.fn(async () => new Response('not json')) }),
    ).toMatchObject({ ok: false, reason: 'network' })
  })

  it('maps an answer to card attrs, and a refusal to none', () => {
    expect(
      previewAttrs({
        ok: true,
        url: 'https://harbour.example/',
        title: 'Tides',
        description: 'How the numbers work.',
        icon: 'https://harbour.example/favicon.ico',
        image: 'https://harbour.example/t.jpg',
      }),
    ).toEqual({
      name: 'Tides',
      description: 'How the numbers work.',
      icon: 'https://harbour.example/favicon.ico',
      image: 'https://harbour.example/t.jpg',
    })
    expect(previewAttrs({ ok: false, url: 'https://x.example/', reason: 'blocked' })).toEqual({})
  })
})
