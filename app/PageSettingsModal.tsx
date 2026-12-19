import type { Editor } from '@tiptap/core'
import { useEffect, useState } from 'react'
import { resolvePageLayout, type PageFontStyle, type PageSettings, type PageSettingsStore } from '../src/editor/core'
import { AiDialog } from './AiDialog'
import { countDocumentText, type DocumentTextStats } from './wordCount'

const FONT_OPTIONS: readonly { readonly id: PageFontStyle; readonly label: string }[] = [
  { id: 'sans', label: 'Default' },
  { id: 'serif', label: 'Serif' },
  { id: 'mono', label: 'Mono' },
]

/** Per-page settings: AI review, typography/width layout, lock status, and document word count. */
export function PageSettingsModal({
  pageId,
  settings,
  editor,
  close,
}: {
  readonly pageId: string
  readonly settings: PageSettingsStore
  readonly editor?: Editor | null
  readonly close: () => void
}) {
  const [initial, setInitial] = useState<PageSettings | null>(null)
  const [value, setValue] = useState<PageSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [stats, setStats] = useState<DocumentTextStats>(() =>
    editor ? countDocumentText(editor.getJSON()) : { words: 0, chars: 0 },
  )

  useEffect(() => {
    if (!editor) return
    const sync = () => setStats(countDocumentText(editor.getJSON()))
    editor.on('update', sync)
    return () => {
      editor.off('update', sync)
    }
  }, [editor])

  useEffect(() => {
    let active = true
    void settings.get(pageId).then(
      (next) => {
        if (active) {
          setInitial(next)
          setValue(next)
          setError('')
        }
      },
      () => {
        if (active) setError('Could not read page settings. Nothing was changed.')
      },
    )
    return () => {
      active = false
    }
  }, [settings, pageId, attempt])

  const layout = resolvePageLayout(value)
  const initialLayout = resolvePageLayout(initial)

  const save = async () => {
    if (!value) return
    setBusy(true)
    setError('')
    try {
      const patch: {
        aiReview: PageSettings['aiReview']
        fullWidth?: boolean
        smallText?: boolean
        fontStyle?: PageFontStyle
      } = { aiReview: value.aiReview }
      if (layout.fullWidth !== initialLayout.fullWidth) patch.fullWidth = layout.fullWidth
      if (layout.smallText !== initialLayout.smallText) patch.smallText = layout.smallText
      if (layout.fontStyle !== initialLayout.fontStyle) patch.fontStyle = layout.fontStyle
      await settings.set(pageId, patch)
      close()
    } catch {
      setError('Could not save page settings. Try again.')
      setBusy(false)
    }
  }
  return (
    <AiDialog title="Page settings" close={close} busy={busy}>
      {error && <p role="alert">{error}</p>}
      {!value ? (
        <>
          <p role="status">{error ? 'Settings unavailable.' : 'Loading settings…'}</p>
          {error && (
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Retry
            </button>
          )}
        </>
      ) : (
        <>
          <p className="ai-muted">These settings apply only to this page, on this browser.</p>
          <label className="ai-check">
            <input
              type="checkbox"
              checked={value.aiReview === 'ask'}
              onChange={(event) => setValue({ ...value, aiReview: event.target.checked ? 'ask' : 'apply' })}
            />
            Review AI changes before applying
          </label>
          <p className="ai-muted">
            When off, proposed edits apply directly. Lock, validation and conflict checks still run. Turn this on to
            undo "Never ask me again".
          </p>

          <section className="page-settings-section" aria-label="Page layout">
            <h3>Page layout</h3>
            <div className="page-settings-fonts" role="group" aria-label="Font style">
              {FONT_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`page-settings-fonts__btn${layout.fontStyle === option.id ? ' is-active' : ''}`}
                  data-font-preview={option.id}
                  aria-pressed={layout.fontStyle === option.id}
                  onClick={() => setValue({ ...value, fontStyle: option.id })}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <label className="ai-check">
              <input
                type="checkbox"
                checked={layout.smallText}
                onChange={(event) => setValue({ ...value, smallText: event.target.checked })}
              />
              Small text
            </label>
            <label className="ai-check">
              <input
                type="checkbox"
                checked={layout.fullWidth}
                onChange={(event) => setValue({ ...value, fullWidth: event.target.checked })}
              />
              Full width
            </label>
          </section>

          {editor && (
            <p className="page-settings-stats" aria-label="Document statistics">
              Word count: <strong>{stats.words}</strong> {stats.words === 1 ? 'word' : 'words'} ·{' '}
              <strong>{stats.chars}</strong> {stats.chars === 1 ? 'character' : 'characters'}
            </p>
          )}

          <p>Page lock: {value.locked ? 'Locked' : 'Unlocked'}. Use the lock control in the toolbar to change it.</p>
          <footer className="ai-dialog__actions">
            <button type="button" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button type="button" disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save settings'}
            </button>
          </footer>
        </>
      )}
    </AiDialog>
  )
}
