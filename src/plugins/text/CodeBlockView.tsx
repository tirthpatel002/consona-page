import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { ChevronDown, Hash, WrapText } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon, lucideStrokeForSize, Popover } from '../../editor/core'
import { filterCodeLanguages, findCodeLanguage } from './codeLanguages'

const ICON = { size: 15, strokeWidth: lucideStrokeForSize(15, 2) } as const

/** Code block with searchable language selector, wrap toggle, line numbers toggle, copy, and caption. */
export function CodeBlockView({ node, editor, updateAttributes }: ReactNodeViewProps) {
  const [editable, setEditable] = useState(editor.isEditable)
  const [copied, setCopied] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [langQuery, setLangQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const sync = () => setEditable(editor.isEditable)
    editor.on('transaction', sync)
    editor.on('update', sync)
    return () => {
      editor.off('transaction', sync)
      editor.off('update', sync)
    }
  }, [editor])

  useEffect(() => {
    if (langOpen) {
      queueMicrotask(() => searchRef.current?.focus())
    }
  }, [langOpen])

  const language = typeof node.attrs.language === 'string' ? node.attrs.language : ''
  const wrap = Boolean(node.attrs.wrap)
  const lineNumbers = Boolean(node.attrs.lineNumbers)
  const caption = typeof node.attrs.caption === 'string' ? node.attrs.caption : ''

  const currentLang = findCodeLanguage(language)
  const filteredLanguages = useMemo(() => filterCodeLanguages(langQuery), [langQuery])
  const clampedActiveIndex = filteredLanguages.length === 0 ? 0 : Math.min(activeIndex, filteredLanguages.length - 1)

  const lineCount = useMemo(() => {
    const text = node.textContent
    if (!text) return 1
    return Math.max(1, text.split('\n').length)
  }, [node.textContent])

  const selectLanguage = (id: string) => {
    updateAttributes({ language: id === 'plaintext' ? null : id })
    setLangOpen(false)
    setLangQuery('')
  }

  return (
    <NodeViewWrapper
      data-language={language || undefined}
      data-wrap={wrap ? 'true' : undefined}
      data-line-numbers={lineNumbers ? 'true' : undefined}
    >
      <div className="page-code-block__toolbar" contentEditable={false} data-block-ui="">
        {editable ? (
          <Popover
            label="Select code language"
            open={langOpen}
            onOpenChange={(nextOpen) => {
              setLangOpen(nextOpen)
              if (nextOpen) {
                setLangQuery('')
                setActiveIndex(0)
              }
            }}
            className="page-code-block__lang-popover"
            trigger={({ open, toggle }) => (
              <button
                type="button"
                className="page-code-block__lang-btn"
                aria-label="Select language"
                aria-haspopup="listbox"
                aria-expanded={open}
                onMouseDown={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                }}
                onClick={(event) => {
                  event.stopPropagation()
                  toggle(event)
                }}
              >
                <span>{currentLang.label}</span>
                <ChevronDown size={13} aria-hidden="true" />
              </button>
            )}
          >
            <div className="page-code-block__lang-menu" data-block-ui="">
              <input
                ref={searchRef}
                type="text"
                className="page-code-block__lang-search"
                aria-label="Search language"
                placeholder="Search language…"
                value={langQuery}
                onChange={(event) => {
                  setLangQuery(event.currentTarget.value)
                  setActiveIndex(0)
                }}
                onKeyDown={(event) => {
                  event.stopPropagation()
                  if (event.key === 'ArrowDown') {
                    event.preventDefault()
                    setActiveIndex((prev) =>
                      filteredLanguages.length === 0 ? 0 : (prev + 1) % filteredLanguages.length,
                    )
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault()
                    setActiveIndex((prev) =>
                      filteredLanguages.length === 0
                        ? 0
                        : (prev - 1 + filteredLanguages.length) % filteredLanguages.length,
                    )
                  } else if (event.key === 'Enter' && filteredLanguages[clampedActiveIndex]) {
                    event.preventDefault()
                    selectLanguage(filteredLanguages[clampedActiveIndex].id)
                  } else if (event.key === 'Escape') {
                    event.preventDefault()
                    setLangOpen(false)
                  }
                }}
              />
              <div className="page-code-block__lang-list" role="listbox" aria-label="Languages">
                {filteredLanguages.length === 0 ? (
                  <div className="page-code-block__lang-empty">No matching language</div>
                ) : (
                  filteredLanguages.map((lang, index) => {
                    const selected = lang.id === currentLang.id
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`page-code-block__lang-option${selected ? ' is-current' : ''}${index === clampedActiveIndex ? ' is-highlighted' : ''}`}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => selectLanguage(lang.id)}
                      >
                        <span>{lang.label}</span>
                        {selected ? <Icon name="check" size={13} /> : null}
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          </Popover>
        ) : language ? (
          <span className="page-code-block__lang">{currentLang.label}</span>
        ) : null}

        {editable ? (
          <>
            <button
              type="button"
              className={wrap ? 'is-active' : undefined}
              title={wrap ? 'Unwrap code' : 'Wrap code'}
              aria-label="Wrap code"
              aria-pressed={wrap}
              onMouseDown={(event) => {
                event.preventDefault()
                event.stopPropagation()
              }}
              onClick={() => updateAttributes({ wrap: !wrap })}
            >
              <WrapText size={15} strokeWidth={lucideStrokeForSize(15, 2)} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={lineNumbers ? 'is-active' : undefined}
              title={lineNumbers ? 'Hide line numbers' : 'Show line numbers'}
              aria-label="Line numbers"
              aria-pressed={lineNumbers}
              onMouseDown={(event) => {
                event.preventDefault()
                event.stopPropagation()
              }}
              onClick={() => updateAttributes({ lineNumbers: !lineNumbers })}
            >
              <Hash size={15} strokeWidth={lucideStrokeForSize(15, 2)} aria-hidden="true" />
            </button>
          </>
        ) : null}

        <button
          type="button"
          title={copied ? 'Copied' : 'Copy code'}
          aria-label={copied ? 'Copied' : 'Copy code'}
          onMouseDown={(event) => {
            event.preventDefault()
            event.stopPropagation()
          }}
          onClick={async () => {
            if (!navigator.clipboard?.writeText) return
            try {
              await navigator.clipboard.writeText(node.textContent)
            } catch {
              return
            }
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1600)
          }}
        >
          <Icon name={copied ? 'check' : 'copy'} {...ICON} />
        </button>
      </div>

      <div className="page-code-block__body">
        {lineNumbers ? (
          <div className="page-code-block__gutter" contentEditable={false} aria-hidden="true">
            {Array.from({ length: lineCount }, (_, index) => (
              <span key={index} className="page-code-block__line-number">
                {index + 1}
              </span>
            ))}
          </div>
        ) : null}
        <pre spellCheck={false}>
          <NodeViewContent<'code'> as="code" />
        </pre>
      </div>

      {editable ? (
        <div
          className="page-code-block__caption-bar"
          data-empty={caption.trim().length === 0 ? 'true' : undefined}
          contentEditable={false}
          data-block-ui=""
        >
          <input
            type="text"
            className="page-code-block__caption-input"
            aria-label="Code caption"
            placeholder="Write a caption…"
            value={caption}
            onChange={(event) => updateAttributes({ caption: event.currentTarget.value })}
            onKeyDown={(event) => event.stopPropagation()}
          />
        </div>
      ) : caption.trim().length > 0 ? (
        <figcaption className="page-code-block__caption" contentEditable={false}>
          {caption}
        </figcaption>
      ) : null}
    </NodeViewWrapper>
  )
}
