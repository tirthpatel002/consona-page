// CSS can draw text that React never renders, so the read-view rule needs a second check at the source:
// a placeholder drawn with `content:` belongs to the editor and must be scoped to an editable root.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOTS = ['src', 'app']

/** Wording that is a message to a reader, not a prompt for an editor. */
const READER_MESSAGES = ['This file could not be loaded. Open the original file.']

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : cssFiles(path)
    return path.endsWith('.css') ? [path] : []
  })
}

function proseDeclarations(css: string): { selector: string; text: string }[] {
  const found: { selector: string; text: string }[] = []
  const rule = /([^{}]+)\{([^{}]*)\}/g
  for (const match of css.matchAll(rule)) {
    const selector = match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim()
    for (const declaration of match[2].matchAll(/content:\s*(['"])(.*?)\1/g)) {
      const text = declaration[2]
      // attr() pulls its text from the DOM, and a single glyph or symbol is not wording.
      if (text.includes('attr(')) continue
      if (!/[A-Za-z]/.test(text) || !text.includes(' ')) continue
      found.push({ selector, text })
    }
  }
  return found
}

describe('text drawn by CSS', () => {
  it('is a placeholder only while the page is editable, or a message meant for a reader', () => {
    const offenders: string[] = []
    for (const root of ROOTS) {
      for (const file of cssFiles(root)) {
        for (const { selector, text } of proseDeclarations(readFileSync(file, 'utf8'))) {
          if (READER_MESSAGES.includes(text)) continue
          if (selector.includes("[contenteditable='true']")) continue
          offenders.push(`${file}: "${text}" under "${selector}"`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
