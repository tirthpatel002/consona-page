import {
  BadgeCheck,
  CalendarDays,
  File as FileGlyph,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  ShieldAlert,
} from 'lucide-react'
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { Popover } from '../../editor/core'
import type { RollupOriginalCell } from '../computed'
import type { FStyleSpan } from '../formula/eval'
import { isHttpUrl, isSafeImageUrl, isSafeMediaDataUrl, propertyType } from '../properties'
import { cellValue } from '../query'
import {
  LOCAL_AUTHOR,
  type DateValue,
  type FileValue,
  type PersonValue,
  type Property,
  type SelectOption,
  type StoredRow,
  type VerificationValue,
} from '../types'
import { useDatabaseHost } from './host'
import { TagPicker } from './tagPicker'
import { displayText, formatNumber, progressOf } from './model'
import { Select } from './select'
import { DateInput } from './dateInput'
import { formatDateText } from './dateFormat'

const optionsOf = (property: Property): readonly SelectOption[] =>
  property.type === 'select' || property.type === 'multi_select' || property.type === 'status'
    ? property.config.options
    : []

/** How a link reads to a person: host and path, without the scheme or a leading www. */
export function readableUrl(text: string): string {
  const trimmed = text.trim()
  const withoutScheme = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
  const withoutWww = withoutScheme.replace(/^www\./i, '')
  return withoutWww.replace(/\/+$/, '') || trimmed
}

/** The glyph a file gets from its extension, so a cell says what kind of file it holds before the name is read. */
export function fileIcon(name: string): ReactNode {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'heic', 'bmp'].includes(ext))
    return <FileImage size={12} aria-hidden="true" />
  if (['mp4', 'mov', 'webm', 'mkv', 'avi'].includes(ext)) return <FileVideo size={12} aria-hidden="true" />
  if (['mp3', 'wav', 'm4a', 'ogg', 'flac'].includes(ext)) return <FileAudio size={12} aria-hidden="true" />
  if (['csv', 'xlsx', 'xls', 'numbers'].includes(ext)) return <FileSpreadsheet size={12} aria-hidden="true" />
  if (['zip', 'tar', 'gz', 'rar', '7z'].includes(ext)) return <FileArchive size={12} aria-hidden="true" />
  if (['pdf', 'doc', 'docx', 'txt', 'md', 'rtf'].includes(ext)) return <FileText size={12} aria-hidden="true" />
  return <FileGlyph size={12} aria-hidden="true" />
}

export const Chip = ({ option }: { readonly option: SelectOption }) => (
  <span className={`page-db__chip page-db__chip--${option.color}`}>
    <span className="page-db__chip-text">{option.name}</span>
  </span>
)

/**
 * A long link breaks after its path separators and nowhere else: a URL split at a hyphen leaves "q1-" ending a
 * line, which reads as two broken things. Each segment is unbreakable, so the break lands on a slash.
 */
const linkSegments = (text: string): React.ReactNode[] => {
  const parts = text.split('/')
  return parts.map((part, i) => (
    <span key={`${String(i)}-${part}`} style={{ whiteSpace: 'nowrap' }}>
      {part}
      {/* The break sits on the separator, drawn as its own box so the address itself carries no hidden
          characters. */}
      {i < parts.length - 1 ? <wbr /> : null}
      {i < parts.length - 1 ? '/' : ''}
    </span>
  ))
}

const safeHref = (text: string, type: 'url' | 'email' | 'phone'): string | null => {
  const t = text.trim()
  if (!t) return null
  if (type === 'email') return `mailto:${t}`
  if (type === 'phone') return `tel:${t.replace(/[^\d+]/g, '')}`
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

/** Read-only rendering of a cell, used by lists, peeks and locked views. */
/**
 * The face beside a name. The box is a fixed size whether a face or a letter sits in it, so a missing or broken
 * image never changes the row's height and never leaves a broken-image icon: the letter takes over instead.
 */
export function PersonAvatar({ person }: { readonly person: PersonValue }) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)
  const raw = person.avatarUrl?.trim() ?? ''
  const url = raw && isSafeImageUrl(raw) ? raw : ''
  const broken = brokenUrl === url
  return (
    <span className="page-db__avatar" aria-hidden="true">
      {/* The letter is always there, under the face: a slow image, a broken one and no image all read the same,
          and none of them leaves an empty circle. */}
      <span className="page-db__avatar-initial">{person.name.trim().slice(0, 1).toUpperCase()}</span>
      {url && !broken ? (
        <img className="page-db__avatar-img" src={url} alt="" onError={() => setBrokenUrl(url)} />
      ) : null}
    </span>
  )
}

/**
 * A chip label that ends in an ellipsis when it does not fit its box.
 *
 * The browser's own text-overflow was measured here and does not paint the dots inside a table cell: the
 * element clips at its edge and the glyph never appears, so a long name read as a name that had been cut by
 * hand. This label measures the room it actually has and cuts the string itself, so the rendered text ends in
 * the ellipsis character at any width, which is what a reader sees and what the matrix checks.
 */
export function ChipLabel({ text }: { readonly text: string }) {
  const ref = useRef<HTMLSpanElement | null>(null)
  const [shown, setShown] = useState(text)
  useLayoutEffect(() => {
    const el = ref.current
    const chip = el?.parentElement
    const cell = el?.closest('.page-db__td')
    if (!el || !chip || !cell) return
    const fit = () => {
      // Measure the real remaining width inside the table cell rather than the label's own shrink-wrapped
      // clientWidth (measuring clientWidth - 8 recursively chewed full names down to a single letter).
      el.textContent = text
      const cellRect = cell.getBoundingClientRect()
      const padRight = Number.parseFloat(getComputedStyle(cell).paddingRight || '0') || 0
      const elRect = el.getBoundingClientRect()
      let trailing = 0
      for (let sib = el.nextElementSibling; sib; sib = sib.nextElementSibling) {
        trailing += sib.getBoundingClientRect().width + 4
      }
      for (let sib = chip.nextElementSibling; sib; sib = sib.nextElementSibling) {
        if (sib.classList.contains('page-db__chip-probe')) continue
        trailing += sib.getBoundingClientRect().width + 6
      }
      const avail = Math.floor(cellRect.right - padRight - elRect.left - trailing - 4)
      if (avail < 8) return
      if (el.scrollWidth <= avail) {
        setShown(text)
        return
      }
      const fits = (candidate: string) => {
        el.textContent = candidate
        return el.scrollWidth <= avail
      }
      let lo = 0
      let hi = text.length
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2)
        if (fits(`${text.slice(0, mid).trimEnd()}\u2026`)) lo = mid
        else hi = mid - 1
      }
      const cut = `${text.slice(0, lo).trimEnd()}\u2026`
      el.textContent = cut
      setShown(cut)
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(fit)
    ro.observe(cell)
    return () => ro.disconnect()
  }, [text])
  return (
    <span ref={ref} className="page-db__chip-text">
      {shown}
    </span>
  )
}

/** A person reads as a face and a name, the same shape the reference product uses. */
export function PersonChip({ person }: { readonly person: PersonValue }) {
  return (
    <span className="page-db__chip page-db__chip--default page-db__person">
      <PersonAvatar person={person} />
      <ChipLabel text={person.name} />
    </span>
  )
}

/** Set by a table row: chips share one line there, so a row never grows past its height for a cell's content. */
export const OneLineChips = createContext(false)

/**
 * A run of chips. In a table cell it keeps one line: the chips that do not fit are replaced by a "+N" chip, so
 * the row stays the height of a row and the reader can still see there is more. The full list stays in the cell
 * editor and in the peek. Outside a table the chips wrap as before, so a card can show every tag.
 */
export function ChipLine({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  const clamp = useContext(OneLineChips)
  // Only chips are counted and clamped. A cell also holds controls that are not values - the "+" that adds a
  // person or a tag, or file upload tools - and counting those turned one person into a "+2" chip with no face and no name.
  const all = Children.toArray(children)
  const isChip = (node: ReactNode): boolean => {
    if (!isValidElement(node)) return false
    if (node.type === Chip || node.type === PersonChip || node.type === FileChip) return true
    if (node.type === 'span') {
      const cls = (node.props as { readonly className?: unknown }).className
      return typeof cls !== 'string' || !cls.split(/\s+/).includes('page-db__file-tools')
    }
    return false
  }
  const items = all.filter(isChip)
  const tail = all.filter((node) => !isChip(node))
  // One chip is a value, not a list: a "+1" in its place would hide the only person the cell has, so it stays
  // and shrinks with an ellipsis instead.
  const single = items.length === 1
  const probe = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState(items.length)
  useLayoutEffect(() => {
    if (!clamp) return
    const el = probe.current
    if (!el) return
    const measure = () => {
      const kids = [...el.children] as HTMLElement[]
      if (kids.length === 0) {
        setShown((prev) => (prev === 0 ? prev : 0))
        return
      }
      const line = kids[0]?.offsetTop ?? 0
      const fits = kids.filter((k) => k.offsetTop === line).length
      // One slot goes to the "+N" chip, so the last chip that fits makes room for it.
      const next = fits >= kids.length ? kids.length : single ? 1 : Math.max(0, fits - 1)
      setShown((prev) => (prev === next ? prev : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [clamp, items.length, single])
  const wrap = (extra: string) => ['page-db__chips', extra, className].filter(Boolean).join(' ')
  if (!clamp) return <span className={wrap(single ? 'page-db__chips--single' : '')}>{children}</span>
  const visibleCount = Math.min(shown, items.length)
  const hidden = items.length - visibleCount
  return (
    <span className={wrap(single ? 'page-db__chips--single' : '')}>
      {items.slice(0, visibleCount)}
      {hidden > 0 ? (
        <span className="page-db__chip page-db__chip--default page-db__chip-more" title={`${String(hidden)} more`}>
          +{hidden}
        </span>
      ) : null}
      {tail}
      {/* The full run, laid out off-screen at the cell's own width: what fits is measured here, so the count
          does not depend on how many chips are drawn. */}
      <span ref={probe} className="page-db__chip-probe" aria-hidden="true">
        {items}
      </span>
    </span>
  )
}

function RichFormulaSpans({ spans }: { readonly spans: readonly FStyleSpan[] }) {
  return (
    <span className="page-db__formula-rich">
      {spans.map((span, idx) => {
        const classes = ['page-db__fspan']
        for (const s of span.styles ?? []) {
          if (s === 'b') classes.push('is-bold')
          else if (s === 'i') classes.push('is-italic')
          else if (s === 'u') classes.push('is-underline')
          else if (s === 's') classes.push('is-strike')
          else if (s === 'c') classes.push('is-code')
          else if (s.endsWith('_background')) classes.push(`page-db__fbg--${s.replace('_background', '')}`)
          else classes.push(`page-db__ftext--${s}`)
        }
        const cls = classes.join(' ')
        if (span.url && isHttpUrl(span.url)) {
          return (
            <a
              key={idx}
              className={`${cls} page-db__flink`}
              href={span.url}
              target="_blank"
              rel="noreferrer noopener"
              onClick={(e) => {
                e.stopPropagation()
              }}
            >
              {span.text}
            </a>
          )
        }
        return (
          <span key={idx} className={cls}>
            {span.text}
          </span>
        )
      })}
    </span>
  )
}

function VerificationBadge({ value }: { readonly value: VerificationValue | null | undefined }) {
  if (!value || value.state !== 'verified') {
    return <span className="page-db__chip page-db__chip--default page-db__verify-chip is-unverified">Unverified</span>
  }
  const expired = value.expiresAt ? value.expiresAt.slice(0, 10) < new Date().toISOString().slice(0, 10) : false
  return (
    <span
      className={`page-db__chip page-db__verify-chip ${expired ? 'page-db__chip--red is-expired' : 'page-db__chip--green is-verified'}`}
      title={[
        value.owner?.name ? `Verified by ${value.owner.name}` : 'Verified',
        value.expiresAt ? `${expired ? 'Expired' : 'Expires'} ${value.expiresAt.slice(0, 10)}` : null,
      ]
        .filter(Boolean)
        .join(' · ')}
    >
      {expired ? <ShieldAlert size={12} aria-hidden="true" /> : <BadgeCheck size={12} aria-hidden="true" />}
      <span className="page-db__chip-text">
        {expired ? 'Expired' : 'Verified'}
        {value.expiresAt && !expired ? ` · ${value.expiresAt.slice(0, 10)}` : ''}
      </span>
    </span>
  )
}

export function CellDisplay({
  property,
  row,
  richSpans,
  rollupOriginal,
}: {
  readonly property: Property
  readonly row: StoredRow
  readonly richSpans?: readonly FStyleSpan[]
  readonly rollupOriginal?: RollupOriginalCell
}) {
  const host = useDatabaseHost()
  if (richSpans && richSpans.length > 0) {
    return <RichFormulaSpans spans={richSpans} />
  }
  if (rollupOriginal && rollupOriginal.rows.length > 0) {
    return (
      <ChipLine className="page-db__rollup-orig">
        {rollupOriginal.rows.map((relRow) => {
          const v = cellValue(rollupOriginal.property, relRow, host?.currentActor)
          if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) return null
          return (
            <span key={relRow.id} className="page-db__rollup-item">
              <CellDisplay property={rollupOriginal.property} row={relRow} />
            </span>
          )
        })}
      </ChipLine>
    )
  }
  const value = cellValue(property, row, host?.currentActor)
  switch (property.type) {
    case 'select': {
      const option = property.config.options.find((o) => o.id === value)
      return option ? <Chip option={option} /> : null
    }
    case 'status': {
      if (property.config.showAs === 'checkbox') {
        const completeGroup =
          property.config.groups.find((g) => g.id === 'complete') ??
          property.config.groups[property.config.groups.length - 1]
        const checked = typeof value === 'string' && Boolean(completeGroup?.optionIds.includes(value))
        return <input type="checkbox" checked={checked} readOnly tabIndex={-1} aria-label={property.name} />
      }
      const option = property.config.options.find((o) => o.id === value)
      return option ? <Chip option={option} /> : null
    }
    case 'multi_select': {
      const ids = (value as readonly string[] | undefined) ?? []
      return (
        <ChipLine>
          {ids.map((id) => {
            const option = property.config.options.find((o) => o.id === id)
            return option ? <Chip key={id} option={option} /> : null
          })}
        </ChipLine>
      )
    }
    case 'date': {
      const d = value as DateValue | null | undefined
      if (!d?.start) return null
      const text = formatDateText(d, property.config.dateFormat ? { format: property.config.dateFormat } : undefined)
      return (
        <span className="page-db__chip page-db__chip--default page-db__date" title={text}>
          <CalendarDays size={12} aria-hidden="true" />
          {text}
        </span>
      )
    }
    case 'files': {
      const files = (value as readonly FileValue[] | undefined) ?? []
      if (!files.length) return null
      return (
        <ChipLine>
          {files.map((f, i) => (
            <FileChip key={`${f.name}-${String(i)}`} file={f} />
          ))}
        </ChipLine>
      )
    }
    case 'person':
    case 'created_by':
    case 'last_edited_by': {
      const people = (value as readonly PersonValue[] | undefined) ?? []
      if (people.length === 0) return null
      return (
        <ChipLine>
          {people.map((person) => (
            <PersonChip key={person.id} person={person} />
          ))}
        </ChipLine>
      )
    }
    case 'checkbox':
      return <input type="checkbox" checked={value === true} readOnly tabIndex={-1} aria-label={property.name} />
    case 'verification':
      return <VerificationBadge value={value as VerificationValue | null | undefined} />
    case 'number': {
      if (typeof value !== 'number') return null
      const { showAs, color, showNumber } = property.config
      if (showAs === 'number') return <>{formatNumber(value, property)}</>
      const share = progressOf(value, property)
      const pct = Math.round(share * 100)
      const r = 7
      const circ = 2 * Math.PI * r
      return (
        <span className="page-db__progress" data-as={showAs} data-color={color ?? 'green'}>
          {showAs === 'ring' ? (
            <svg className="page-db__progress-ring" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <circle className="page-db__progress-ring-bg" cx="9" cy="9" r={r} fill="none" strokeWidth="2.5" />
              <circle
                className="page-db__progress-ring-fg"
                cx="9"
                cy="9"
                r={r}
                fill="none"
                strokeWidth="2.5"
                strokeDasharray={circ}
                strokeDashoffset={circ * (1 - share)}
                transform="rotate(-90 9 9)"
              />
            </svg>
          ) : (
            <span className="page-db__progress-track">
              <span className="page-db__progress-fill" style={{ width: `${String(pct)}%` }} />
            </span>
          )}
          {showNumber !== false ? <span>{formatNumber(value, property)}</span> : null}
        </span>
      )
    }
    case 'place': {
      const p = value as { name: string; address?: string } | undefined
      return p ? <span title={p.address}>{p.name}</span> : null
    }
    case 'url':
    case 'email':
    case 'phone': {
      const text = typeof value === 'string' ? value : ''
      const href = safeHref(text, property.type)
      const shown = property.type === 'url' ? readableUrl(text) : text
      const body = property.type === 'url' ? linkSegments(shown) : shown
      return href ? (
        <a href={href} target="_blank" rel="noreferrer noopener">
          {body}
        </a>
      ) : (
        <>{body}</>
      )
    }
    default:
      return <>{displayText(property, row)}</>
  }
}

export interface CellEditorProps {
  readonly property: Property
  readonly row: StoredRow
  readonly disabled?: boolean
  /** When true, text and title cells render a multi-line auto-resizing textarea instead of a single-line input. */
  readonly wrap?: boolean
  readonly onCommit: (value: unknown) => void
  /** Creates a new select option by name and sets it on the row in one step. Without it, tags can only be picked. */
  readonly onCreateOption?: (options: readonly SelectOption[], value: unknown) => void
  /** Adds a person to the property and sets the row in one step. Without it, people can only be picked. */
  readonly onCreatePerson?: (people: readonly PersonValue[], value: readonly PersonValue[]) => void
}

const commitOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
  if (event.key === 'Enter') event.currentTarget.blur()
  if (event.key === 'Escape') {
    event.currentTarget.value = event.currentTarget.defaultValue
    event.currentTarget.blur()
  }
}

function TextEditor({
  label,
  value,
  disabled,
  wrap,
  phone,
  onCommit,
}: {
  readonly label: string
  readonly value: string
  readonly disabled?: boolean
  readonly wrap?: boolean
  readonly phone?: boolean
  readonly onCommit: (v: unknown) => void
}) {
  const areaRef = useRef<HTMLTextAreaElement | null>(null)
  const resize = (el: HTMLTextAreaElement | null) => {
    if (!el) return
    el.style.height = 'auto'
    if (el.scrollHeight > 0) el.style.height = `${String(el.scrollHeight)}px`
  }
  useLayoutEffect(() => {
    if (wrap && !phone) resize(areaRef.current)
  }, [wrap, phone, value])
  if (wrap && !phone) {
    return (
      <textarea
        ref={areaRef}
        key={value}
        rows={1}
        className="page-db__input page-db__input--wrap"
        aria-label={label}
        defaultValue={value}
        disabled={disabled}
        onInput={(e) => {
          resize(e.currentTarget)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            e.currentTarget.blur()
          }
          if (e.key === 'Escape') {
            e.currentTarget.value = e.currentTarget.defaultValue
            resize(e.currentTarget)
            e.currentTarget.blur()
          }
        }}
        onBlur={(e) => {
          if (e.currentTarget.value !== e.currentTarget.defaultValue) onCommit(e.currentTarget.value)
        }}
      />
    )
  }
  return (
    <input
      key={value}
      className="page-db__input"
      aria-label={label}
      defaultValue={value}
      disabled={disabled}
      // A phone opens the keyboard the value calls for.
      {...(phone ? { inputMode: 'tel' as const, autoComplete: 'off', spellCheck: false } : {})}
      onKeyDown={commitOnEnter}
      onBlur={(e) => {
        if (e.currentTarget.value !== e.currentTarget.defaultValue) onCommit(e.currentTarget.value)
      }}
    />
  )
}

/** An inline editor for one cell. Read-only types fall back to the display. */
export function CellEditor({
  property,
  row,
  disabled,
  wrap,
  onCommit,
  onCreateOption,
  onCreatePerson,
}: CellEditorProps) {
  const def = propertyType(property.type)
  const value = cellValue(property, row)
  const label = property.name
  if (def.readOnly || def.computed) return <CellDisplay property={property} row={row} />

  if (property.type === 'person') {
    const people = property.config.people
    const picked = (value as readonly PersonValue[] | undefined) ?? []
    return (
      <ChipLine>
        {picked.map((person) => (
          <span key={person.id} className="page-db__chip page-db__chip--default page-db__person">
            <PersonAvatar person={person} />
            <ChipLabel text={person.name} />
            {disabled ? null : (
              <button
                type="button"
                className="page-db__chip-x"
                aria-label={`Remove ${person.name}`}
                onClick={() => onCommit(picked.filter((p) => p.id !== person.id))}
              >
                ×
              </button>
            )}
          </span>
        ))}
        {disabled ? null : (
          <TagPicker
            property={property}
            options={people.map((person) => ({ id: person.id, name: person.name, color: 'gray' as const }))}
            selected={picked.map((person) => person.id)}
            multi
            onChange={(ids) => onCommit(people.filter((person) => ids.includes(person.id)))}
            {...(onCreatePerson
              ? {
                  onCreateOption: (options: readonly SelectOption[], ids: string[]) => {
                    const added = options[options.length - 1]
                    if (!added) return
                    const nextPeople = [...people, { id: added.id, name: added.name }]
                    onCreatePerson(
                      nextPeople,
                      nextPeople.filter((person) => ids.includes(person.id)),
                    )
                  },
                }
              : {})}
          />
        )}
      </ChipLine>
    )
  }
  if (property.type === 'place')
    return (
      <PlaceCell
        label={label}
        value={value as { name: string; address?: string; lat?: number; lng?: number } | undefined}
        disabled={disabled}
        onCommit={onCommit}
      />
    )
  switch (property.type) {
    case 'url':
    case 'email':
      return (
        <LinkCell
          property={property}
          label={label}
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          onCommit={onCommit}
        />
      )
    case 'title':
    case 'text':
    case 'phone':
      return (
        <TextEditor
          label={label}
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          wrap={wrap}
          phone={property.type === 'phone'}
          onCommit={onCommit}
        />
      )
    case 'number':
      return (
        <input
          key={typeof value === 'number' ? value : ''}
          className="page-db__input page-db__input--number"
          aria-label={label}
          inputMode="decimal"
          defaultValue={typeof value === 'number' ? String(value) : ''}
          disabled={disabled}
          onKeyDown={commitOnEnter}
          onBlur={(e) => {
            const raw = e.currentTarget.value.trim()
            if (raw === e.currentTarget.defaultValue) return
            if (raw === '') return onCommit(null)
            // "1,200" is a number people type; "abc" is not a number at all and must not be stored.
            const parsed = Number(raw.replace(/,/g, ''))
            if (!Number.isFinite(parsed)) {
              e.currentTarget.value = e.currentTarget.defaultValue
              return
            }
            onCommit(parsed)
          }}
        />
      )
    case 'checkbox':
      return (
        <input
          type="checkbox"
          aria-label={label}
          checked={value === true}
          disabled={disabled}
          onChange={(e) => {
            onCommit(e.currentTarget.checked)
          }}
        />
      )
    case 'select':
    case 'status':
      if (property.type === 'status' && property.config.showAs === 'checkbox') {
        const completeGroup =
          property.config.groups.find((g) => g.id === 'complete') ??
          property.config.groups[property.config.groups.length - 1]
        const firstGroup = property.config.groups[0]
        const checked = typeof value === 'string' && Boolean(completeGroup?.optionIds.includes(value))
        return (
          <input
            type="checkbox"
            aria-label={label}
            checked={checked}
            disabled={disabled}
            onChange={(e) => {
              const targetId = e.currentTarget.checked
                ? (completeGroup?.optionIds[0] ??
                  property.config.options[property.config.options.length - 1]?.id ??
                  null)
                : (firstGroup?.optionIds[0] ?? property.config.options[0]?.id ?? null)
              onCommit(targetId)
            }}
          />
        )
      }
      return disabled ? (
        <CellDisplay property={property} row={row} />
      ) : (
        <TagPicker
          property={property}
          options={optionsOf(property)}
          {...(property.type === 'status' ? { groups: property.config.groups } : {})}
          selected={typeof value === 'string' ? [value] : []}
          multi={false}
          onChange={(next) => {
            onCommit(next[0] ?? null)
          }}
          {...(onCreateOption
            ? { onCreateOption: (opts: readonly SelectOption[], next: string[]) => onCreateOption(opts, next[0]) }
            : {})}
        />
      )
    case 'verification':
      return (
        <VerificationEditor
          property={property}
          value={(value as VerificationValue | null | undefined) ?? null}
          disabled={disabled}
          onCommit={onCommit}
        />
      )
    case 'multi_select':
      return (
        <MultiSelectEditor
          property={property}
          value={(value as readonly string[] | undefined) ?? []}
          {...{ disabled, onCommit, onCreateOption }}
        />
      )
    case 'date':
      return (
        <DateEditor property={property} value={(value as DateValue | undefined) ?? null} {...{ disabled, onCommit }} />
      )
    case 'files':
      return (
        <FilesEditor
          property={property}
          value={(value as readonly FileValue[] | undefined) ?? []}
          {...{ disabled, onCommit }}
        />
      )
    default:
      return <CellDisplay property={property} row={row} />
  }
}

const IMAGE_NAME = /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i
const VIDEO_NAME = /\.(mp4|webm|mov|m4v|ogv)$/i

/** What a file is, from its media type first and its name second: a data URL has no other signal. */
export function fileKind(file: FileValue): 'image' | 'video' | 'file' {
  const type = (file.type ?? '').toLowerCase()
  if (type.startsWith('image/')) return 'image'
  if (type.startsWith('video/')) return 'video'
  if (file.url?.startsWith('data:image/')) return 'image'
  if (file.url?.startsWith('data:video/')) return 'video'
  if (IMAGE_NAME.test(file.name)) return 'image'
  if (VIDEO_NAME.test(file.name)) return 'video'
  return 'file'
}

/**
 * One file in a cell. Pictures and video fill the same square at the same size, so a row of them lines up whatever
 * the media; a click opens the file full size. Anything else keeps the name chip with its type icon.
 */
const safeFileHref = (url: string | undefined): string | null => {
  if (!url) return null
  const trimmed = url.trim()
  if (isSafeMediaDataUrl(trimmed)) return trimmed
  return safeHref(trimmed, 'url')
}

export function FileChip({ file }: { readonly file: FileValue }) {
  const kind = fileKind(file)
  const href = safeFileHref(file.url)
  if (kind !== 'file' && href) {
    const label = `${kind === 'image' ? 'Image' : 'Video'} ${file.name}`
    return (
      <a
        className="page-db__file-media"
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        aria-label={label}
        title={file.name}
        onClick={(event) => {
          event.stopPropagation()
        }}
      >
        {kind === 'image' ? (
          <img className="page-db__file-thumb" src={href} alt={file.name} loading="lazy" />
        ) : (
          <video
            className="page-db__file-thumb"
            src={href}
            muted
            playsInline
            preload="metadata"
            aria-label={file.name}
          />
        )}
      </a>
    )
  }
  return (
    <span className="page-db__chip page-db__chip--default page-db__file">
      {fileIcon(file.name)}
      {href ? (
        <a href={href} target="_blank" rel="noreferrer noopener">
          {file.name}
        </a>
      ) : (
        file.name
      )}
    </span>
  )
}

/** A link you can click, with the editor behind a small control so the cell still reads as a value. */
function LinkCell({
  property,
  label,
  value,
  disabled,
  onCommit,
}: {
  readonly property: Property
  readonly label: string
  readonly value: string
  readonly disabled?: boolean
  readonly onCommit: (v: unknown) => void
}) {
  const [editing, setEditing] = useState(false)
  const href = safeHref(value, property.type === 'email' ? 'email' : 'url')
  const shown = property.type === 'email' ? value : readableUrl(value)
  if (disabled || editing || !value || !href) {
    return (
      <input
        key={value}
        className="page-db__input"
        aria-label={label}
        defaultValue={value}
        disabled={disabled}
        autoFocus={editing}
        inputMode={property.type === 'email' ? 'email' : 'url'}
        autoComplete="off"
        spellCheck={false}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.currentTarget.value = event.currentTarget.defaultValue
            setEditing(false)
            return
          }
          commitOnEnter(event)
        }}
        onBlur={(event) => {
          setEditing(false)
          if (event.currentTarget.value !== event.currentTarget.defaultValue) onCommit(event.currentTarget.value)
        }}
      />
    )
  }
  return (
    <span className="page-db__linkcell">
      <a href={href} target="_blank" rel="noreferrer noopener" title={value}>
        {shown}
      </a>
      <button
        type="button"
        className="page-db__linkcell-edit"
        aria-label={`Edit ${label}`}
        onClick={() => {
          setEditing(true)
        }}
      >
        Edit
      </button>
    </span>
  )
}

function MultiSelectEditor({
  property,
  value,
  disabled,
  onCommit,
  onCreateOption,
}: {
  readonly property: Property
  readonly value: readonly string[]
  readonly disabled?: boolean
  readonly onCommit: (v: unknown) => void
  readonly onCreateOption?: CellEditorProps['onCreateOption']
}) {
  const options = optionsOf(property)
  return (
    <ChipLine>
      {value.map((id) => {
        const option = options.find((o) => o.id === id)
        if (!option) return null
        return (
          <span key={id} className={`page-db__chip page-db__chip--${option.color}`}>
            <span className="page-db__chip-text">{option.name}</span>
            {disabled ? null : (
              <button
                type="button"
                className="page-db__chip-x"
                aria-label={`Remove ${option.name}`}
                onClick={() => {
                  onCommit(value.filter((v) => v !== id))
                }}
              >
                ×
              </button>
            )}
          </span>
        )
      })}
      {disabled ? null : (
        <TagPicker
          property={property}
          options={options}
          selected={value}
          multi
          onChange={onCommit}
          {...(onCreateOption
            ? { onCreateOption: (opts: readonly SelectOption[], next: string[]) => onCreateOption(opts, next) }
            : {})}
        />
      )}
    </ChipLine>
  )
}

function DateEditor({
  property,
  value,
  disabled,
  onCommit,
}: {
  readonly property: Property
  readonly value: DateValue | null
  readonly disabled?: boolean
  readonly onCommit: (v: unknown) => void
}) {
  const time = property.type === 'date' && property.config.includeTime
  const [range, setRange] = useState(Boolean(value?.end))
  const fit = (s: string | undefined) => (s ? (time ? s.slice(0, 16) : s.slice(0, 10)) : '')
  const emit = (start: string, end: string) => {
    if (!start) return onCommit(null)
    const next: DateValue = {
      start,
      ...(range && end ? { end } : {}),
      ...(value?.timeZone ? { timeZone: value.timeZone } : {}),
      ...(value?.reminder === undefined ? {} : { reminder: value.reminder }),
    }
    onCommit(next)
  }
  return (
    // One line, always: the range toggle lives in the calendar footer, so the cell
    // holds two triggers and an arrow and nothing else.
    <span className="page-db__date" key={JSON.stringify(value)}>
      <DateInput
        className="page-db__input"
        aria-label={`${property.name} start`}
        withTime={time}
        value={fit(value?.start)}
        disabled={disabled}
        rangeAction={
          disabled || !value
            ? undefined
            : {
                label: range ? 'Remove end date' : 'Add end date',
                onClick: () => {
                  if (range) {
                    setRange(false)
                    onCommit({ ...value, end: undefined })
                  } else setRange(true)
                },
              }
        }
        onChange={(v) => {
          emit(v, fit(value?.end))
        }}
      />
      {range ? (
        <>
          <span className="page-db__date-arrow" aria-hidden="true">
            →
          </span>
          <DateInput
            className="page-db__input"
            aria-label={`${property.name} end`}
            withTime={time}
            value={fit(value?.end)}
            disabled={disabled}
            onChange={(v) => {
              emit(fit(value?.start), v)
            }}
          />
        </>
      ) : null}
    </span>
  )
}

/** Upload reads the bytes into the value, so a cell keeps its file after a reload with no server behind it. */
const MAX_INLINE_BYTES = 2 * 1024 * 1024

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      resolve(String(reader.result ?? ''))
    }
    reader.onerror = () => {
      reject(reader.error ?? new Error('Could not read the file'))
    }
    reader.readAsDataURL(file)
  })

function FilesEditor({
  value,
  disabled,
  onCommit,
}: {
  readonly property: Property
  readonly value: readonly FileValue[]
  readonly disabled?: boolean
  readonly onCommit: (v: unknown) => void
}) {
  const input = useRef<HTMLInputElement | null>(null)
  return (
    <ChipLine>
      {value.map((f, i) => {
        const media = fileKind(f) !== 'file'
        return (
          <span
            key={`${f.name}-${String(i)}`}
            className={media ? 'page-db__file-slot' : 'page-db__chip page-db__chip--default'}
          >
            <FileChip file={f} />
            {disabled ? null : (
              <button
                type="button"
                className={media ? 'page-db__file-x' : 'page-db__chip-x'}
                aria-label={`Remove ${f.name}`}
                onClick={() => {
                  onCommit(value.filter((_, j) => j !== i))
                }}
              >
                ×
              </button>
            )}
          </span>
        )
      })}
      {disabled ? null : (
        <span className="page-db__file-tools">
          <input
            ref={input}
            type="file"
            multiple
            hidden
            aria-label="Upload files"
            onChange={(event) => {
              const picked = [...(event.currentTarget.files ?? [])]
              const field = event.currentTarget
              if (picked.length === 0) return
              void Promise.all(
                picked.map(async (file): Promise<FileValue | null> => {
                  if (file.size > MAX_INLINE_BYTES) return null
                  try {
                    const url = await readAsDataUrl(file)
                    if (!isSafeMediaDataUrl(url)) return null
                    return { name: file.name, ...(file.type ? { type: file.type } : {}), url }
                  } catch {
                    return null
                  }
                }),
              ).then((results) => {
                const added = results.filter((f): f is FileValue => f !== null)
                if (added.length > 0) onCommit([...value, ...added])
                field.value = ''
              })
            }}
          />
          <button
            type="button"
            className="page-db__chip page-db__chip--default page-db__file-add"
            onClick={() => {
              input.current?.click()
            }}
          >
            <FileGlyph size={12} aria-hidden="true" />
            Upload
          </button>
          <input
            className="page-db__input page-db__input--add"
            aria-label="Add a link"
            placeholder="Add link"
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              const url = safeHref(e.currentTarget.value, 'url')
              if (!url) return
              onCommit([...value, { name: e.currentTarget.value.trim(), url }])
              e.currentTarget.value = ''
            }}
          />
        </span>
      )}
    </ChipLine>
  )
}

function VerificationEditor({
  property,
  value,
  disabled,
  onCommit,
}: {
  readonly property: Property
  readonly value: VerificationValue | null
  readonly disabled?: boolean
  readonly onCommit: (v: unknown) => void
}) {
  const host = useDatabaseHost()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const actor: PersonValue = host?.currentActor ?? { id: 'local-author', name: LOCAL_AUTHOR }
  const verified = value?.state === 'verified'
  const todayIso = () => new Date().toISOString().slice(0, 10)
  const addDaysIso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

  if (disabled) return <VerificationBadge value={value} />
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="page-db__verify-trigger"
        aria-label={`Edit ${property.name}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <VerificationBadge value={value} />
      </button>
      {open ? (
        <Popover
          anchor={() => triggerRef.current?.getBoundingClientRect() ?? null}
          onClose={() => setOpen(false)}
          label={`${property.name} verification`}
          className="page-db__pop-card page-db__verify-pop"
        >
          <p className="page-db__pop-title">{property.name}</p>
          {verified ? (
            <div className="page-db__verify-meta">
              <span>{value?.owner?.name ? `Verified by ${value.owner.name}` : 'Verified'}</span>
              {value?.verifiedAt ? <span className="page-db__muted">on {value.verifiedAt.slice(0, 10)}</span> : null}
            </div>
          ) : (
            <p className="page-db__muted">Mark this page as verified and optionally set an expiry date.</p>
          )}
          <div className="page-db__verify-actions">
            {verified ? (
              <button
                type="button"
                className="page-db__btn"
                onClick={() => {
                  onCommit({ state: 'unverified', owner: null, verifiedAt: null, expiresAt: null })
                  setOpen(false)
                }}
              >
                Remove verification
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="page-db__btn page-db__btn--primary"
                  onClick={() => {
                    onCommit({ state: 'verified', owner: actor, verifiedAt: todayIso(), expiresAt: null })
                    setOpen(false)
                  }}
                >
                  Verify (no expiry)
                </button>
                <button
                  type="button"
                  className="page-db__btn"
                  onClick={() => {
                    onCommit({ state: 'verified', owner: actor, verifiedAt: todayIso(), expiresAt: addDaysIso(90) })
                    setOpen(false)
                  }}
                >
                  Verify for 90 days
                </button>
              </>
            )}
          </div>
          {verified ? (
            <label className="page-db__field">
              <span>Expires on</span>
              <DateInput
                aria-label="Verification expiry"
                value={value?.expiresAt?.slice(0, 10) ?? ''}
                onChange={(d) => {
                  onCommit({
                    state: 'verified',
                    owner: value?.owner ?? actor,
                    verifiedAt: value?.verifiedAt ?? todayIso(),
                    expiresAt: d || null,
                  })
                }}
              />
            </label>
          ) : null}
        </Popover>
      ) : null}
    </>
  )
}

export interface RelationOption {
  readonly id: string
  readonly title: string
}

/** Edits a relation cell: clickable related pages as chips with remove, plus a searchable picker with inline create. */
export function RelationCell({
  property,
  ids,
  titles,
  options,
  disabled,
  onCommit,
  onOpenRelated,
  onCreateRelated,
}: {
  readonly property: Property
  readonly ids: readonly string[]
  readonly titles: ReadonlyMap<string, string>
  readonly options: readonly RelationOption[]
  readonly disabled?: boolean
  readonly onCommit: (ids: readonly string[]) => void
  readonly onOpenRelated?: (rowId: string) => void
  readonly onCreateRelated?: (title: string) => Promise<string | null> | string | null | undefined
}) {
  const limitOne = property.type === 'relation' && property.config.limitOne
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const addRef = useRef<HTMLButtonElement | null>(null)
  const q = query.trim().toLowerCase()
  const filtered = options.filter((o) => (o.title || 'Untitled').toLowerCase().includes(q))
  const exact = options.some((o) => o.title.trim().toLowerCase() === q)
  const canCreate = q !== '' && !exact && onCreateRelated !== undefined
  const showAdd = !disabled && (options.length > 0 || onCreateRelated !== undefined)

  const toggleOption = (id: string) => {
    if (ids.includes(id)) {
      onCommit(ids.filter((x) => x !== id))
    } else if (limitOne) {
      onCommit([id])
      setOpen(false)
      setQuery('')
    } else {
      onCommit([...ids, id])
    }
  }

  return (
    <ChipLine className="page-db__relation">
      {ids.map((id) => {
        const label = titles.get(id) || 'Untitled'
        return (
          <span key={id} className="page-db__chip page-db__chip--default">
            {onOpenRelated ? (
              <button
                type="button"
                className="page-db__chip-link"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenRelated(id)
                }}
              >
                <span className="page-db__chip-text">{label}</span>
              </button>
            ) : (
              <span className="page-db__chip-text">{label}</span>
            )}
            {disabled ? null : (
              <button
                type="button"
                className="page-db__chip-x"
                aria-label={`Remove ${label}`}
                onClick={() => {
                  onCommit(ids.filter((x) => x !== id))
                }}
              >
                ×
              </button>
            )}
          </span>
        )
      })}
      {showAdd ? (
        <button
          ref={addRef}
          type="button"
          className="page-db__sel--chip"
          aria-label={`Add to ${property.name}`}
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
        >
          +
        </button>
      ) : null}
      {open ? (
        <Popover
          anchor={() => addRef.current?.getBoundingClientRect() ?? null}
          onClose={() => {
            setOpen(false)
            setQuery('')
          }}
          label={`Pick ${property.name}`}
          className="page-db__pop-card page-db__tagpop"
        >
          <input
            className="page-db__tagpop-search"
            aria-label={`Search ${property.name}`}
            placeholder={onCreateRelated ? 'Search or create page…' : 'Search pages…'}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              if (filtered[0] && !canCreate) toggleOption(filtered[0].id)
              else if (canCreate && onCreateRelated) {
                const titleToCreate = query.trim()
                setQuery('')
                setOpen(false)
                void Promise.resolve(onCreateRelated(titleToCreate)).then((newId) => {
                  if (newId) onCommit(limitOne ? [newId] : [...ids, newId])
                })
              }
            }}
          />
          <div role="listbox" aria-label={`${property.name} pages`} className="page-db__tagpop-list">
            {filtered.map((o) => {
              const active = ids.includes(o.id)
              return (
                <button
                  key={o.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className="page-db__tagpop-item"
                  onClick={() => toggleOption(o.id)}
                >
                  <span>{o.title || 'Untitled'}</span>
                  {active ? <span aria-hidden="true">✓</span> : null}
                </button>
              )
            })}
            {filtered.length === 0 && !canCreate ? (
              <div className="page-db__muted page-db__tagpop-none">No matching pages</div>
            ) : null}
            {canCreate && onCreateRelated ? (
              <button
                type="button"
                className="page-db__tagpop-item page-db__tagpop-create"
                onClick={() => {
                  const titleToCreate = query.trim()
                  setQuery('')
                  setOpen(false)
                  void Promise.resolve(onCreateRelated(titleToCreate)).then((newId) => {
                    if (newId) onCommit(limitOne ? [newId] : [...ids, newId])
                  })
                }}
              >
                + Create &ldquo;{query.trim()}&rdquo;
              </button>
            ) : null}
          </div>
        </Popover>
      ) : null}
    </ChipLine>
  )
}

interface PlaceLike {
  readonly name: string
  readonly address?: string
  readonly lat?: number
  readonly lng?: number
}

/** A place cell: a name, plus a lookup when the host provides one (address and coordinates come from it). */
function PlaceCell({
  label,
  value,
  disabled,
  onCommit,
}: {
  readonly label: string
  readonly value: PlaceLike | undefined
  readonly disabled?: boolean
  readonly onCommit: (v: unknown) => void
}) {
  const host = useDatabaseHost()
  const lookup = host?.lookupPlace
  const [found, setFound] = useState<readonly PlaceLike[] | null>(null)
  const [busy, setBusy] = useState(false)
  const name = value?.name ?? ''
  return (
    <span className="page-db__place">
      <input
        key={name}
        className="page-db__input"
        aria-label={label}
        defaultValue={name}
        disabled={disabled}
        onKeyDown={commitOnEnter}
        onBlur={(e) => {
          const next = e.currentTarget.value.trim()
          if (next === name) return
          onCommit(next === '' ? null : { name: next })
        }}
      />
      {lookup && !disabled ? (
        <button
          type="button"
          className="page-db__link-btn"
          disabled={busy || name === ''}
          onClick={() => {
            setBusy(true)
            void lookup(name)
              .then((r) => {
                setFound(r.slice(0, 8))
              })
              .catch(() => {
                setFound([])
              })
              .finally(() => {
                setBusy(false)
              })
          }}
        >
          Find
        </button>
      ) : null}
      {found ? (
        found.length === 0 ? (
          <span className="page-db__muted">No match</span>
        ) : (
          <Select
            aria-label={`Matches for ${label}`}
            value=""
            onChange={(e) => {
              const pick = found[Number(e.currentTarget.value)]
              setFound(null)
              if (pick) onCommit(pick)
            }}
          >
            <option value="">Choose…</option>
            {found.map((f, i) => (
              <option key={`${f.name}${String(i)}`} value={i}>
                {[f.name, f.address].filter(Boolean).join(', ')}
              </option>
            ))}
          </Select>
        )
      ) : null}
    </span>
  )
}
