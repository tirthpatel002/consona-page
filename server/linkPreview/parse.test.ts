import { describe, expect, it } from 'vitest'
import { decodeEntities, parseLinkPreview } from './parse.ts'

describe('link preview parser', () => {
  it('reads the Open Graph tags', () => {
    const html = `<html><head>
      <meta property="og:title" content="A field guide to tide tables">
      <meta property="og:description" content="How the numbers are worked out, and where they lie.">
      <meta property="og:image" content="/images/tides.jpg">
      <meta property="og:site_name" content="Harbour Notes">
      <link rel="icon" href="/favicon-32.png">
      <title>ignored when og:title is present</title>
    </head></html>`
    const preview = parseLinkPreview(html, 'https://harbour.example/guides/tides')
    expect(preview.title).toBe('A field guide to tide tables')
    expect(preview.description).toBe('How the numbers are worked out, and where they lie.')
    expect(preview.siteName).toBe('Harbour Notes')
    expect(preview.image).toBe('https://harbour.example/images/tides.jpg')
    expect(preview.icon).toBe('https://harbour.example/favicon-32.png')
    expect(preview.url).toBe('https://harbour.example/guides/tides')
  })

  it('falls back to the title tag and the plain description', () => {
    const html = `<head><title>  Tide tables &amp; charts </title>
      <meta name="description" content="Plain description here."></head>`
    const preview = parseLinkPreview(html, 'https://harbour.example/')
    expect(preview.title).toBe('Tide tables & charts')
    expect(preview.description).toBe('Plain description here.')
  })

  it('takes attributes in either order and single quotes', () => {
    const html = `<meta content='Single quoted title' property='og:title'>`
    expect(parseLinkPreview(html, 'https://example.com/').title).toBe('Single quoted title')
  })

  it('resolves relative urls against the final url and refuses non-http ones', () => {
    const html = `<meta property="og:image" content="//cdn.example.com/a.png">
      <meta property="og:title" content="x">
      <link rel="icon" href="data:image/png;base64,AAA">`
    const preview = parseLinkPreview(html, 'https://harbour.example/deep/page')
    expect(preview.image).toBe('https://cdn.example.com/a.png')
    expect(preview.icon).toBe('https://harbour.example/favicon.ico')
  })

  it('falls back to the hostname for the site name', () => {
    const preview = parseLinkPreview('<title>x</title>', 'https://www.harbour.example/page')
    expect(preview.siteName).toBe('harbour.example')
  })

  it('returns only the url when the page says nothing', () => {
    expect(parseLinkPreview('<html><body>plain</body></html>', 'https://harbour.example/')).toEqual({
      url: 'https://harbour.example/',
      siteName: 'harbour.example',
      icon: 'https://harbour.example/favicon.ico',
    })
  })

  it('clips a long description and decodes numeric entities', () => {
    const long = 'a'.repeat(400)
    const preview = parseLinkPreview(`<meta property="og:description" content="${long}">`, 'https://example.com/')
    expect(preview.description?.length).toBe(300)
    expect(preview.description?.endsWith('…')).toBe(true)
    expect(decodeEntities('&#65;&#x42;&amp;')).toBe('AB&')
  })

  it('does not throw on out-of-range numeric character entities', () => {
    expect(decodeEntities('A &#99999999; B &#x110000; C &#xdeadbeef;')).toBe(
      'A &#99999999; B &#x110000; C &#xdeadbeef;',
    )
    expect(decodeEntities('&#x10ffff;')).toBe(String.fromCodePoint(0x10ffff))
  })
})
