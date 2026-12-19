import { useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Flame,
  Heart,
  HelpCircle,
  Info,
  Lightbulb,
  Pin,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { Popover } from '../../editor/core'
import {
  CALLOUT_DEFAULT_GLYPHS,
  CALLOUT_EMOJIS,
  CALLOUT_LUCIDE_ICON_IDS,
  CALLOUT_VARIANTS,
  type CalloutLucideIconId,
  type CalloutVariant,
} from './model'

const LUCIDE_MAP: Record<CalloutLucideIconId, LucideIcon> = {
  info: Info,
  check: CheckCircle2,
  'alert-triangle': AlertTriangle,
  'alert-circle': AlertCircle,
  lightbulb: Lightbulb,
  flame: Flame,
  sparkles: Sparkles,
  bookmark: Bookmark,
  star: Star,
  pin: Pin,
  rocket: Rocket,
  shield: Shield,
  'book-open': BookOpen,
  'help-circle': HelpCircle,
  zap: Zap,
  heart: Heart,
}

const LUCIDE_PREFIX = 'lucide:'

const isLucideIconId = (id: string): id is CalloutLucideIconId => Object.hasOwn(LUCIDE_MAP, id)

/** Renders either a host-selected Lucide icon, a chosen emoji, or the variant's default glyph. */
export function CalloutIconGlyph({ variant, icon }: { readonly variant: CalloutVariant; readonly icon?: string }) {
  if (icon && icon.startsWith(LUCIDE_PREFIX)) {
    const id = icon.slice(LUCIDE_PREFIX.length)
    if (isLucideIconId(id)) {
      const IconComponent = LUCIDE_MAP[id]
      return <IconComponent size={14} strokeWidth={2} aria-hidden="true" />
    }
  }
  if (icon && icon.trim().length > 0) {
    return <span className="page-callout__emoji">{icon}</span>
  }
  return <>{CALLOUT_DEFAULT_GLYPHS[variant]}</>
}

export function isCustomEmojiIcon(icon?: string): boolean {
  return Boolean(icon && !icon.startsWith(LUCIDE_PREFIX) && icon.trim().length > 0)
}

export interface CalloutIconPickerProps {
  readonly variant: CalloutVariant
  readonly icon?: string
  readonly onChange: (patch: { readonly variant?: CalloutVariant; readonly icon?: string | undefined }) => void
}

/** Interactive icon, emoji, and color/variant picker anchored to the callout's icon badge. */
export function CalloutIconPicker({ variant, icon, onChange }: CalloutIconPickerProps) {
  const [open, setOpen] = useState(false)
  const emojiMode = isCustomEmojiIcon(icon)

  return (
    <Popover
      label="Callout icon and color"
      open={open}
      onOpenChange={setOpen}
      className="page-callout__picker"
      trigger={({ open: isOpen, toggle }) => (
        <button
          type="button"
          className={`page-callout__icon page-callout__icon-btn${emojiMode ? ' is-emoji' : ''}`}
          aria-label="Change callout icon and color"
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          title="Change icon or color"
          onMouseDown={(event) => {
            event.preventDefault()
            event.stopPropagation()
          }}
          onClick={(event) => {
            event.stopPropagation()
            toggle(event)
          }}
        >
          <CalloutIconGlyph variant={variant} icon={icon} />
        </button>
      )}
    >
      <div className="page-callout__picker-body" data-block-ui="">
        <div className="page-callout__picker-section">
          <div className="page-callout__picker-heading">
            <span>Color</span>
          </div>
          <div className="page-callout__picker-variants" role="group" aria-label="Callout color">
            {CALLOUT_VARIANTS.map((v) => (
              <button
                key={v}
                type="button"
                className={`page-callout__variant-swatch page-callout__variant-swatch--${v}${v === variant ? ' is-active' : ''}`}
                aria-label={`Color ${v}`}
                aria-pressed={v === variant}
                title={v}
                onClick={() => onChange({ variant: v })}
              />
            ))}
          </div>
        </div>
        <div className="page-callout__picker-section">
          <div className="page-callout__picker-heading">
            <span>Icons</span>
            {icon ? (
              <button
                type="button"
                className="page-callout__picker-reset"
                onClick={() => {
                  onChange({ icon: undefined })
                  setOpen(false)
                }}
              >
                Default
              </button>
            ) : null}
          </div>
          <div className="page-callout__picker-grid" role="group" aria-label="Callout icons">
            {CALLOUT_LUCIDE_ICON_IDS.map((id) => {
              const value = `${LUCIDE_PREFIX}${id}`
              const IconComp = LUCIDE_MAP[id]
              const active = icon === value
              return (
                <button
                  key={id}
                  type="button"
                  className={`page-callout__picker-item${active ? ' is-active' : ''}`}
                  aria-label={`Icon ${id}`}
                  aria-pressed={active}
                  title={id}
                  onClick={() => {
                    onChange({ icon: value })
                    setOpen(false)
                  }}
                >
                  <IconComp size={15} strokeWidth={1.85} aria-hidden="true" />
                </button>
              )
            })}
          </div>
        </div>
        <div className="page-callout__picker-section">
          <div className="page-callout__picker-heading">
            <span>Emoji</span>
          </div>
          <div className="page-callout__picker-grid" role="group" aria-label="Callout emojis">
            {CALLOUT_EMOJIS.map((emoji) => {
              const active = icon === emoji
              return (
                <button
                  key={emoji}
                  type="button"
                  className={`page-callout__picker-item page-callout__picker-item--emoji${active ? ' is-active' : ''}`}
                  aria-label={`Emoji ${emoji}`}
                  aria-pressed={active}
                  onClick={() => {
                    onChange({ icon: emoji })
                    setOpen(false)
                  }}
                >
                  {emoji}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </Popover>
  )
}
