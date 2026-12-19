import { useState, type FormEvent } from 'react'
import { Icon, lucideStrokeForSize } from '../../editor/core'
import { EmojiPicker } from '../../plugins/emoji/EmojiPicker'
import { BANNER_ICON_CHOICES, BANNER_ICON_PREFIX, isSafeBannerIconUrl } from './bannerModel'

type PickerTab = 'emoji' | 'icons'

export interface IconPickerProps {
  readonly currentEmoji: string | null
  readonly currentIcon: string | null
  readonly onSelectEmoji: (emoji: string) => void
  readonly onSelectIcon: (icon: string) => void
  readonly onRemove: () => void
  readonly close: () => void
}

/** Tabbed Emoji + Built-in Icon + Safe Image URL picker for page icons, with Remove control. */
export function IconPicker({
  currentEmoji,
  currentIcon,
  onSelectEmoji,
  onSelectIcon,
  onRemove,
  close,
}: IconPickerProps) {
  const [tab, setTab] = useState<PickerTab>(currentIcon ? 'icons' : 'emoji')
  const [customUrl, setCustomUrl] = useState('')
  const [urlError, setUrlError] = useState('')
  const hasAny = Boolean(currentEmoji || currentIcon)

  const submitUrl = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = customUrl.trim()
    if (!isSafeBannerIconUrl(trimmed)) {
      setUrlError('Enter a valid http(s) or image URL.')
      return
    }
    setUrlError('')
    onSelectIcon(trimmed)
    close()
  }

  return (
    <div className="app-icon-picker">
      <div className="app-icon-picker__header">
        <div className="app-icon-picker__tabs" role="tablist" aria-label="Icon type">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'emoji'}
            className={tab === 'emoji' ? 'is-active' : undefined}
            onClick={() => setTab('emoji')}
          >
            Emoji
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'icons'}
            className={tab === 'icons' ? 'is-active' : undefined}
            onClick={() => setTab('icons')}
          >
            Icons
          </button>
        </div>
        {hasAny && (
          <button
            type="button"
            className="app-icon-picker__remove"
            onClick={() => {
              onRemove()
              close()
            }}
          >
            Remove
          </button>
        )}
      </div>

      {tab === 'emoji' ? (
        <EmojiPicker
          close={close}
          onSelect={(emoji) => {
            onSelectEmoji(emoji)
            close()
          }}
        />
      ) : (
        <div className="app-icon-picker__icons-body">
          <div className="app-icon-picker__grid" role="group" aria-label="Choose an icon">
            {BANNER_ICON_CHOICES.map((choice) => {
              const value = `${BANNER_ICON_PREFIX}${choice.name}`
              const active = currentIcon === value
              return (
                <button
                  key={choice.name}
                  type="button"
                  title={choice.label}
                  aria-label={choice.label}
                  aria-pressed={active}
                  className={active ? 'is-active' : undefined}
                  onClick={() => {
                    onSelectIcon(value)
                    close()
                  }}
                >
                  <Icon name={choice.name} size={18} strokeWidth={lucideStrokeForSize(18, 2)} />
                </button>
              )
            })}
          </div>
          <form className="app-icon-picker__url" onSubmit={submitUrl}>
            <input
              type="url"
              value={customUrl}
              placeholder="Paste image icon URL…"
              aria-label="Custom icon image URL"
              onChange={(event) => {
                setCustomUrl(event.target.value)
                if (urlError) setUrlError('')
              }}
            />
            <button type="submit">Use URL</button>
          </form>
          {urlError && (
            <p className="app-icon-picker__error" role="alert">
              {urlError}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
