import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

/** A target the server refuses to fetch: not http(s), not public, or resolving to a private address. */
export class BlockedTarget extends Error {
  readonly reason: 'scheme' | 'credentials' | 'address' | 'dns' | 'port'
  constructor(reason: 'scheme' | 'credentials' | 'address' | 'dns' | 'port', message: string) {
    super(message)
    this.name = 'BlockedTarget'
    this.reason = reason
  }
}

export interface ResolvedPublicTarget {
  readonly url: URL
  readonly address: string
  readonly family: 4 | 6
}

type Resolver = (hostname: string) => Promise<readonly string[]>

const resolveAll: Resolver = async (hostname) => {
  const found = await lookup(hostname, { all: true, verbatim: true })
  return found.map((entry) => entry.address)
}

const v4 = (address: string): number[] | null => {
  const parts = address.split('.')
  if (parts.length !== 4) return null
  const octets = parts.map((part) => Number(part))
  return octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? octets : null
}

const inV4 = (octets: number[], prefix: readonly number[], bits: number): boolean => {
  const value = ((octets[0] ?? 0) << 24) + ((octets[1] ?? 0) << 16) + ((octets[2] ?? 0) << 8) + (octets[3] ?? 0)
  const base = ((prefix[0] ?? 0) << 24) + ((prefix[1] ?? 0) << 16) + ((prefix[2] ?? 0) << 8) + (prefix[3] ?? 0)
  const mask = bits === 0 ? 0 : (-1 << (32 - bits)) >>> 0
  return (value & mask) >>> 0 === (base & mask) >>> 0
}

/** Ranges that must never be reached from a server: loopback, private, link-local, CGNAT, docs and reserved. */
const BLOCKED_V4: readonly (readonly [readonly number[], number])[] = [
  [[0, 0, 0, 0], 8],
  [[10, 0, 0, 0], 8],
  [[100, 64, 0, 0], 10],
  [[127, 0, 0, 0], 8],
  [[169, 254, 0, 0], 16],
  [[172, 16, 0, 0], 12],
  [[192, 0, 0, 0], 24],
  [[192, 0, 2, 0], 24],
  [[192, 88, 99, 0], 24],
  [[192, 168, 0, 0], 16],
  [[198, 18, 0, 0], 15],
  [[198, 51, 100, 0], 24],
  [[203, 0, 113, 0], 24],
  [[224, 0, 0, 0], 4],
  [[240, 0, 0, 0], 4],
]

const expandV6 = (address: string): number[] | null => {
  const raw = address.split('%')[0] ?? ''
  // An IPv4 tail (::ffff:127.0.0.1) is two 16-bit groups once expanded.
  const dotted = /^(.*:)?(\d+\.\d+\.\d+\.\d+)$/.exec(raw)
  const bare = dotted
    ? (() => {
        const octets = (dotted[2] ?? '').split('.').map(Number)
        const high = ((octets[0] ?? 0) << 8) + (octets[1] ?? 0)
        const low = ((octets[2] ?? 0) << 8) + (octets[3] ?? 0)
        return `${dotted[1] ?? ''}${high.toString(16)}:${low.toString(16)}`
      })()
    : raw
  const halves = bare.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves[1] ? halves[1].split(':') : []
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0
  if (fill < 0) return null
  const groups = [...head, ...Array<string>(fill).fill('0'), ...tail]
  if (groups.length !== 8) return null
  const numbers = groups.map((group) => Number.parseInt(group || '0', 16))
  return numbers.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? numbers : null
}

/** True for any address a server should not fetch on someone else's behalf. */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) {
    const octets = v4(address)
    if (!octets) return true
    return BLOCKED_V4.some(([prefix, bits]) => inV4(octets, prefix, bits))
  }
  if (family === 6) {
    const groups = expandV6(address)
    if (!groups) return true
    const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = groups
    // An IPv4-mapped address (::ffff:10.0.0.1) is checked as the IPv4 address it carries.
    const mapped = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff
    if (mapped) {
      const octets = [g6 >> 8, g6 & 0xff, g7 >> 8, g7 & 0xff]
      return BLOCKED_V4.some(([prefix, bits]) => inV4(octets, prefix, bits))
    }
    if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return true // ::/96 IPv4-compatible, ::, ::1
    if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0xffff && g5 === 0) return true // ::ffff:0:0:0/96 IPv4-translated
    if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return true // 64:ff9b::/96 NAT64
    if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0x0001) return true // 64:ff9b:1::/48 NAT64 local-use
    if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true // 100::/64 Discard-Only
    if (g0 === 0x2001 && g1 === 0x0000) return true // 2001::/32 Teredo
    if (g0 === 0x2001 && g1 === 0x0002 && g2 === 0x0000) return true // 2001:2::/48 Benchmarking
    if (g0 === 0x2001 && g1 === 0x0db8) return true // 2001:db8::/32 Documentation
    if (g0 === 0x2002) return true // 2002::/16 6to4
    if ((g0 & 0xfe00) === 0xfc00) return true // fc00::/7 unique local
    if ((g0 & 0xffc0) === 0xfe80) return true // fe80::/10 link local
    if ((g0 & 0xff00) === 0xff00) return true // ff00::/8 multicast
    if ((g0 & 0xffc0) === 0xfec0) return true // fec0::/10 site local (deprecated)
    return false
  }
  return true
}

/**
 * Checks a URL is something the server may fetch and returns the validated URL along with the resolved
 * public IP address to pin the outbound connection to, preventing DNS-rebinding TOCTOU races.
 */
export async function resolveAndAssertPublicHttpUrl(
  raw: string,
  resolve: Resolver = resolveAll,
): Promise<ResolvedPublicTarget> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new BlockedTarget('scheme', 'Not a URL.')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BlockedTarget('scheme', 'Only http and https.')
  if (url.username || url.password) throw new BlockedTarget('credentials', 'Credentials in the URL.')
  if (url.port && !['80', '443', ''].includes(url.port)) throw new BlockedTarget('port', 'Only the default ports.')

  const host = url.hostname.replace(/^\[|\]$/g, '')
  const literalFamily = isIP(host)
  if (literalFamily === 4 || literalFamily === 6) {
    if (isBlockedAddress(host)) throw new BlockedTarget('address', 'That address is not reachable from the server.')
    return { url, address: host, family: literalFamily }
  }
  let addresses: readonly string[]
  try {
    addresses = await resolve(host)
  } catch {
    throw new BlockedTarget('dns', 'That host does not resolve.')
  }
  if (addresses.length === 0) throw new BlockedTarget('dns', 'That host does not resolve.')
  for (const address of addresses) {
    if (isBlockedAddress(address)) throw new BlockedTarget('address', 'That host resolves to a private address.')
  }
  const first = addresses[0]
  const family = first ? isIP(first) : 0
  if (!first || (family !== 4 && family !== 6)) {
    throw new BlockedTarget('dns', 'That host does not resolve.')
  }
  return { url, address: first, family }
}

/**
 * Checks a URL is something the server may fetch: http(s), no credentials, and every address its host
 * resolves to is public. Run again for each redirect hop, because a public host may redirect inward.
 */
export async function assertPublicHttpUrl(raw: string, resolve: Resolver = resolveAll): Promise<URL> {
  const resolved = await resolveAndAssertPublicHttpUrl(raw, resolve)
  return resolved.url
}
