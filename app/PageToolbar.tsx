import { useEffect, useState, type ReactNode } from 'react'
import {
  pageToolbarItems,
  historyToolbarItems,
  Toolbar,
  VersionsModal,
  type PageController,
  type ToolbarItem,
} from '../src/editor/core'
import { countDocumentText, type DocumentTextStats } from './wordCount'

/** Formatting chrome under the banner. Title lives on the banner, not here. */
export function PageToolbar({
  page,
  end,
  onPresent,
}: {
  readonly page: PageController
  readonly end?: ReactNode
  readonly onPresent?: () => void
}) {
  const [versionsOpen, setVersionsOpen] = useState(false)
  const { editor, versionStore } = page
  const [stats, setStats] = useState<DocumentTextStats>(() =>
    editor ? countDocumentText(editor.getJSON()) : { words: 0, chars: 0 },
  )

  useEffect(() => {
    if (!editor) return
    const sync = () => setStats(countDocumentText(editor.getJSON()))
    const id = window.setTimeout(sync, 0)
    editor.on('update', sync)
    return () => {
      window.clearTimeout(id)
      editor.off('update', sync)
    }
  }, [editor])

  if (!editor) return null

  const versionsItem: ToolbarItem | null = versionStore
    ? {
        id: 'core:versions',
        group: 'history',
        label: 'Version history',
        title: 'Version history',
        icon: 'history',
        isEnabled: () => true,
        run: () => setVersionsOpen(true),
      }
    : null

  const presentItem: ToolbarItem | null = onPresent
    ? {
        id: 'core:present',
        group: 'page',
        label: 'Present',
        title: 'Presentation mode (⌘⌥P)',
        icon: 'presentation',
        isEnabled: () => true,
        run: () => onPresent(),
      }
    : null

  const items = [
    ...historyToolbarItems,
    ...(versionsItem ? [versionsItem] : []),
    ...page.registry.toolbarItems,
    ...pageToolbarItems,
    ...(presentItem ? [presentItem] : []),
  ].filter((item) => item.placement !== 'bubble')

  const toolbarEnd = (
    <div className="page-toolbar__end-wrap">
      <span className="page-toolbar__stats" aria-label="Word and character count" title="Word and character count">
        {stats.words} {stats.words === 1 ? 'word' : 'words'} · {stats.chars} {stats.chars === 1 ? 'char' : 'chars'}
      </span>
      {end}
    </div>
  )

  return (
    <>
      <Toolbar
        editor={editor}
        items={items}
        blocks={page.registry.blocks}
        panels={page.registry.panels}
        openPanels={page.openPanels}
        onTogglePanel={page.togglePanel}
        end={toolbarEnd}
      />
      {versionsOpen && versionStore && (
        <VersionsModal editor={editor} store={versionStore} close={() => setVersionsOpen(false)} />
      )}
    </>
  )
}
