// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CellEditor, FileChip, fileKind } from './cells'
import type { FileValue, Property, StoredRow } from '../types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ''
})

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const MP4 = 'data:video/mp4;base64,AAAAIGZ0eXA='
const PDF = 'data:application/pdf;base64,JVBERi0='

const files: Property = { id: 'files', name: 'Attachments', type: 'files', config: {} }
const row: StoredRow = {
  id: 'r1',
  databaseId: 'd1',
  values: { title: 'Warehouse cost review' },
  revision: 1,
  seq: 1,
  createdAt: 0,
  updatedAt: 0,
}

describe('a file in a cell', () => {
  it('tells media from documents by type first, then by name', () => {
    expect(fileKind({ name: 'shot', type: 'image/png' })).toBe('image')
    expect(fileKind({ name: 'clip', type: 'video/mp4' })).toBe('video')
    expect(fileKind({ name: 'shot.png' })).toBe('image')
    expect(fileKind({ name: 'clip.mov' })).toBe('video')
    expect(fileKind({ name: 'brief.pdf', type: 'application/pdf' })).toBe('file')
  })

  it('draws a picture as a thumbnail that opens the file full size', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<FileChip file={{ name: 'shot.png', type: 'image/png', url: PNG }} />))
    const link = el.querySelector('.page-db__file-media')
    expect(link?.getAttribute('href')).toBe(PNG)
    expect(link?.getAttribute('target')).toBe('_blank')
    expect(el.querySelector<HTMLImageElement>('img.page-db__file-thumb')?.getAttribute('src')).toBe(PNG)
    act(() => root.unmount())
  })

  it('draws a video as a thumbnail in the same square, and a document as a chip', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<FileChip file={{ name: 'clip.mp4', type: 'video/mp4', url: MP4 }} />))
    expect(el.querySelector('video.page-db__file-thumb')?.getAttribute('src')).toBe(MP4)
    act(() => root.unmount())
    const second = document.createElement('div')
    document.body.appendChild(second)
    const root2 = createRoot(second)
    const doc: FileValue = { name: 'brief.pdf', type: 'application/pdf', url: PDF }
    act(() => root2.render(<FileChip file={doc} />))
    expect(second.querySelector('.page-db__file-thumb')).toBeNull()
    expect(second.querySelector('.page-db__file')?.textContent).toContain('brief.pdf')
    act(() => root2.unmount())
  })

  it('uploads the chosen files into the cell, bytes and all', async () => {
    const onCommit = vi.fn()
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<CellEditor property={files} row={row} onCommit={onCommit} />))
    const input = el.querySelector<HTMLInputElement>('input[type="file"]')
    expect(input).not.toBeNull()
    expect(input?.hasAttribute('multiple')).toBe(true)
    const picked = [
      new File(['png-bytes'], 'shot.png', { type: 'image/png' }),
      new File(['%PDF-1.4'], 'brief.pdf', { type: 'application/pdf' }),
    ]
    Object.defineProperty(input, 'files', { value: picked, configurable: true })
    await act(async () => {
      input?.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise<void>((r) => setTimeout(r, 120))
    })
    expect(onCommit).toHaveBeenCalled()
    const committed = onCommit.mock.calls[0]?.[0] as readonly FileValue[]
    expect(committed.map((f) => f.name)).toEqual(['shot.png', 'brief.pdf'])
    expect(committed[0]?.url?.startsWith('data:image/png;base64,')).toBe(true)
    expect(committed[1]?.type).toBe('application/pdf')
    act(() => root.unmount())
  })

  it('refuses javascript:, data:text/html, and data:image/svg+xml in FileChip', () => {
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
      'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIj48L3N2Zz4=',
    ]) {
      const el = document.createElement('div')
      document.body.appendChild(el)
      const root = createRoot(el)
      act(() => root.render(<FileChip file={{ name: 'evil.svg', url: bad }} />))
      expect(el.querySelector('a')).toBeNull()
      expect(el.querySelector('img')).toBeNull()
      expect(el.textContent).toContain('evil.svg')
      act(() => root.unmount())
    }
  })
})
