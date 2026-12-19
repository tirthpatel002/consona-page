import type { SlashItem } from './types'

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function compact(text: string): string {
  return text.replace(/\s+/g, '')
}

/** True when every character of `needle` appears in order inside `haystack`. */
function isSubsequence(needle: string, haystack: string): boolean {
  let ni = 0
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi += 1) {
    if (haystack[hi] === needle[ni]) ni += 1
  }
  return ni === needle.length
}

/** True when `needle` matches ordered initials of words in `text` (e.g. "toc" or "tc" -> "Table of contents"). */
function matchesWordInitials(needle: string, text: string): boolean {
  const words = text.split(' ').filter(Boolean)
  if (words.length < 2) return false
  const initials = words.map((word) => word[0] ?? '').join('')
  return isSubsequence(needle, initials)
}

/** Optimal string alignment (Damerau-Levenshtein) distance with adjacent-transposition cost 1. */
function editDistance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = 0; i <= m; i += 1) dp[i][0] = i
  for (let j = 0; j <= n; j += 1) dp[0][j] = j
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let best = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2][j - 2] + 1)
      }
      dp[i][j] = best
    }
  }
  return dp[m][n]
}

function typoMatch(qCompact: string, candidates: readonly string[]): boolean {
  if (qCompact.length < 3) return false
  const maxAllowed = qCompact.length >= 6 ? 2 : 1
  for (const candidate of candidates) {
    if (candidate.length < 3) continue
    if (Math.abs(candidate.length - qCompact.length) <= maxAllowed) {
      const limit = Math.min(maxAllowed, Math.floor(candidate.length / 2))
      if (limit >= 1 && editDistance(qCompact, candidate) <= limit) return true
    }
    // Also tolerate a single typo while typing a prefix of a longer word (e.g. "haed" -> "heading").
    if (candidate.length > qCompact.length) {
      const prefix = candidate.slice(0, qCompact.length)
      const limit = Math.min(maxAllowed, Math.floor(prefix.length / 2))
      if (limit >= 1 && editDistance(qCompact, prefix) <= limit) return true
    }
  }
  return false
}

/**
 * Filters and ranks slash items for a query:
 * 0: title prefix > 1: title word prefix > 2: keyword/group prefix > 3: substring >
 * 4: subsequence / acronym > 5: typo-tolerant edit distance.
 * Stable within a rank (registration order).
 */
export function filterSlashItems(items: readonly SlashItem[], query: string, limit = 50): SlashItem[] {
  const q = normalize(query)
  if (q === '') return items.slice(0, limit)
  const qCompact = compact(q)

  const rank = (item: SlashItem): number => {
    const title = normalize(item.title)
    if (title.startsWith(q)) return 0
    const titleWords = title.split(' ').filter(Boolean)
    if (titleWords.some((word) => word.startsWith(q))) return 1
    const extra = [...(item.keywords ?? []), item.group].map(normalize).filter(Boolean)
    if (extra.some((word) => word.startsWith(q))) return 2
    if (title.includes(q) || extra.some((word) => word.includes(q))) return 3

    // Subsequence / acronym match (e.g. "tbl" -> "table", "bl" -> "Bullet list", "clt" -> "Callout").
    if (
      qCompact.length >= 2 &&
      (matchesWordInitials(qCompact, title) || extra.some((e) => matchesWordInitials(qCompact, e)))
    ) {
      return 4
    }
    if (
      qCompact.length >= 3 &&
      (isSubsequence(qCompact, compact(title)) || extra.some((e) => isSubsequence(qCompact, compact(e))))
    ) {
      return 4
    }

    // Typo-tolerant match across title words and keywords (e.g. "tabke" -> "table", "calout" -> "callout").
    const keywordWords = (item.keywords ?? []).flatMap((kw) => normalize(kw).split(' ')).filter(Boolean)
    const fuzzyPool = [compact(title), ...titleWords, ...keywordWords]
    if (typoMatch(qCompact, fuzzyPool)) return 5

    return -1
  }

  return items
    .map((item, index) => ({ item, index, score: rank(item) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.item)
}
