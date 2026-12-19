import { describe, expect, it } from 'vitest'
import { BlockedTarget, assertPublicHttpUrl, isBlockedAddress, resolveAndAssertPublicHttpUrl } from './guard.ts'

const resolves = (addresses: readonly string[]) => async () => addresses

describe('address guard', () => {
  it('blocks loopback, private, link-local, CGNAT and reserved IPv4', () => {
    for (const address of [
      '127.0.0.1',
      '127.9.9.9',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '255.255.255.255',
    ])
      expect(isBlockedAddress(address), address).toBe(true)
  })

  it('allows ordinary public IPv4', () => {
    for (const address of ['1.1.1.1', '93.184.216.34', '172.15.0.1', '172.32.0.1', '8.8.8.8'])
      expect(isBlockedAddress(address), address).toBe(false)
  })

  it('blocks loopback, unique-local and link-local IPv6, including IPv4-mapped private addresses', () => {
    for (const address of [
      '::1',
      '::',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.5',
    ])
      expect(isBlockedAddress(address), address).toBe(true)
    expect(isBlockedAddress('2606:4700:4700::1111')).toBe(false)
    expect(isBlockedAddress('::ffff:93.184.216.34')).toBe(false)
  })

  it('blocks NAT64, 6to4, Teredo, IPv4-compatible/translated, discard, benchmark and docs IPv6 ranges', () => {
    for (const address of [
      '64:ff9b::127.0.0.1',
      '64:ff9b::7f00:1',
      '64:ff9b:1::1',
      '2002:7f00:0001::1',
      '2001:0000:4136:e378:8000:63bf:3fff:fdd2',
      '::127.0.0.1',
      '::93.184.216.34',
      '::ffff:0:127.0.0.1',
      '::ffff:0:0:1',
      '100::1',
      '2001:2::1',
      '2001:db8::1',
    ])
      expect(isBlockedAddress(address), address).toBe(true)
    // Public global unicast IPv6 outside reserved ranges remains allowed.
    expect(isBlockedAddress('2001:4860:4860::8888')).toBe(false)
  })
})

describe('url guard', () => {
  it('refuses schemes other than http and https', async () => {
    await expect(assertPublicHttpUrl('file:///etc/passwd', resolves(['1.1.1.1']))).rejects.toBeInstanceOf(BlockedTarget)
    await expect(assertPublicHttpUrl('javascript:alert(1)', resolves(['1.1.1.1']))).rejects.toBeInstanceOf(
      BlockedTarget,
    )
    await expect(assertPublicHttpUrl('ftp://example.com/', resolves(['1.1.1.1']))).rejects.toBeInstanceOf(BlockedTarget)
  })

  it('refuses credentials in the url and odd ports', async () => {
    await expect(assertPublicHttpUrl('https://user:pw@example.com/', resolves(['1.1.1.1']))).rejects.toMatchObject({
      reason: 'credentials',
    })
    await expect(assertPublicHttpUrl('https://example.com:8080/', resolves(['1.1.1.1']))).rejects.toMatchObject({
      reason: 'port',
    })
  })

  it('refuses a literal private address without asking DNS', async () => {
    let asked = false
    const resolve = async () => {
      asked = true
      return ['1.1.1.1']
    }
    await expect(assertPublicHttpUrl('http://127.0.0.1:80/', resolve)).rejects.toMatchObject({ reason: 'address' })
    await expect(assertPublicHttpUrl('http://169.254.169.254/latest/meta-data/', resolve)).rejects.toMatchObject({
      reason: 'address',
    })
    expect(asked).toBe(false)
  })

  it('refuses a public name that resolves to a private address', async () => {
    await expect(assertPublicHttpUrl('https://intranet.example/', resolves(['10.0.0.7']))).rejects.toMatchObject({
      reason: 'address',
    })
    // One private address among several is enough to refuse.
    await expect(
      assertPublicHttpUrl('https://mixed.example/', resolves(['93.184.216.34', '192.168.0.10'])),
    ).rejects.toMatchObject({ reason: 'address' })
  })

  it('refuses a name that does not resolve', async () => {
    const failing = async () => {
      throw new Error('ENOTFOUND')
    }
    await expect(assertPublicHttpUrl('https://nope.invalid/', failing)).rejects.toMatchObject({ reason: 'dns' })
  })

  it('accepts a public page and returns the resolved address for DNS pinning', async () => {
    const url = await assertPublicHttpUrl('https://example.com/page', resolves(['93.184.216.34']))
    expect(url.toString()).toBe('https://example.com/page')
    const resolved = await resolveAndAssertPublicHttpUrl('https://example.com/page', resolves(['93.184.216.34']))
    expect(resolved).toEqual({
      url: new URL('https://example.com/page'),
      address: '93.184.216.34',
      family: 4,
    })
    const resolvedV6 = await resolveAndAssertPublicHttpUrl(
      'https://[2606:4700:4700::1111]/page',
      resolves(['127.0.0.1']),
    )
    expect(resolvedV6.address).toBe('2606:4700:4700::1111')
    expect(resolvedV6.family).toBe(6)
  })
})
