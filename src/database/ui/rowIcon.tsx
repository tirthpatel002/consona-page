import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, BarChart3, Bug, CalendarDays, Check, Flame, Lightbulb, Pin, Rocket, Zap } from 'lucide-react'
import type { ReactNode } from 'react'

/** The emoji a row icon can be. A row icon is a signpost, so this is a short, common set rather than a library. */
export const ROW_EMOJI = [
  '\u{1F680}',
  '\u{1F4CC}',
  '\u2705',
  '\u{1F525}',
  '\u26A1',
  '\u{1F41B}',
  '\u{1F4CA}',
  '\u{1F4C5}',
  '\u{1F4A1}',
  '\u{1F6A7}',
  '\u2B50',
  '\u{1F3AF}',
  '\u2757',
  '\u{1F512}',
  '\u{1F9EA}',
  '\u{1F4DD}',
] as const

/** Named glyphs, offered alongside the emoji for anyone who prefers a line icon. */
export const ROW_GLYPHS = [
  'rocket',
  'pin',
  'check',
  'flame',
  'zap',
  'bug',
  'chart',
  'calendar',
  'lightbulb',
  'alert',
] as const

const GLYPH_NODES: Readonly<Record<string, typeof Rocket>> = {
  rocket: Rocket,
  pin: Pin,
  check: Check,
  flame: Flame,
  zap: Zap,
  bug: Bug,
  chart: BarChart3,
  calendar: CalendarDays,
  lightbulb: Lightbulb,
  alert: AlertTriangle,
}

/**
 * A row icon is stored as whatever it is: an emoji character, or the name of a named glyph. Anything else is
 * drawn as the text it is, so a host that stores its own character still shows it.
 */
export function rowIconNode(icon: string, size = 14): ReactNode {
  const Node = GLYPH_NODES[icon]
  return Node ? <Node size={size} aria-hidden="true" /> : <span className="page-db__emoji">{icon}</span>
}

/** The emoji set, grouped the way a person looks for one, each with the words they would search for. */
export const EMOJI_GROUPS: readonly {
  readonly id: string
  readonly label: string
  readonly items: readonly { readonly c: string; readonly n: string }[]
}[] = [
  {
    id: 'work',
    label: 'Work',
    items: [
      { c: '\u{1F680}', n: 'rocket ship launch' },
      { c: '\u{1F4CC}', n: 'pin marker' },
      { c: '\u2705', n: 'check done tick' },
      { c: '\u{1F525}', n: 'fire hot' },
      { c: '\u26A1', n: 'zap bolt fast' },
      { c: '\u{1F41B}', n: 'bug issue' },
      { c: '\u{1F4CA}', n: 'chart bar report' },
      { c: '\u{1F4C8}', n: 'chart up growth' },
      { c: '\u{1F4C9}', n: 'chart down drop' },
      { c: '\u{1F4C5}', n: 'calendar date' },
      { c: '\u{1F4A1}', n: 'idea bulb' },
      { c: '\u{1F6A7}', n: 'construction build' },
      { c: '\u2B50', n: 'star favourite' },
      { c: '\u{1F3AF}', n: 'target goal' },
      { c: '\u2757', n: 'exclamation important' },
      { c: '\u{1F512}', n: 'lock private' },
      { c: '\u{1F9EA}', n: 'test tube experiment' },
      { c: '\u{1F4DD}', n: 'note memo write' },
      { c: '\u{1F4CB}', n: 'clipboard list' },
      { c: '\u{1F4C1}', n: 'folder' },
      { c: '\u{1F5C2}', n: 'archive files' },
      { c: '\u{1F4E6}', n: 'package box shipping' },
      { c: '\u{1F4E7}', n: 'email mail' },
      { c: '\u{1F4AC}', n: 'message chat comment' },
      { c: '\u{1F4DE}', n: 'phone call' },
      { c: '\u{1F5D3}', n: 'calendar planner' },
      { c: '\u{1F5C3}', n: 'card box index' },
    ],
  },
  {
    id: 'people',
    label: 'People',
    items: [
      { c: '\u{1F464}', n: 'person user silhouette' },
      { c: '\u{1F465}', n: 'people team group' },
      { c: '\u{1F9D1}', n: 'person adult' },
      { c: '\u{1F468}', n: 'man' },
      { c: '\u{1F469}', n: 'woman' },
      { c: '\u{1F9D2}', n: 'child kid' },
      { c: '\u{1F44D}', n: 'thumbs up approve' },
      { c: '\u{1F44E}', n: 'thumbs down reject' },
      { c: '\u{1F44B}', n: 'wave hello' },
      { c: '\u{1F64C}', n: 'raised hands celebrate' },
      { c: '\u{1F91D}', n: 'handshake deal' },
      { c: '\u{1F440}', n: 'eyes look watch' },
      { c: '\u{1F9E0}', n: 'brain think' },
      { c: '\u{1F4AA}', n: 'muscle strong' },
    ],
  },
  {
    id: 'nature',
    label: 'Nature',
    items: [
      { c: '\u{1F331}', n: 'seedling plant grow' },
      { c: '\u{1F333}', n: 'tree' },
      { c: '\u{1F33F}', n: 'herb leaf' },
      { c: '\u{1F338}', n: 'blossom flower' },
      { c: '\u2600\uFE0F', n: 'sun sunny' },
      { c: '\u{1F319}', n: 'moon night' },
      { c: '\u{1F308}', n: 'rainbow' },
      { c: '\u2601\uFE0F', n: 'cloud' },
      { c: '\u{1F327}\uFE0F', n: 'rain' },
      { c: '\u2744\uFE0F', n: 'snowflake cold' },
      { c: '\u{1F30D}', n: 'globe earth world' },
      { c: '\u{1F30A}', n: 'wave water ocean' },
      { c: '\u{1F43E}', n: 'paw animal' },
      { c: '\u{1F436}', n: 'dog' },
      { c: '\u{1F431}', n: 'cat' },
      { c: '\u{1F426}', n: 'bird' },
      { c: '\u{1F41D}', n: 'bee' },
      { c: '\u{1F98B}', n: 'butterfly' },
    ],
  },
  {
    id: 'food',
    label: 'Food',
    items: [
      { c: '\u2615', n: 'coffee cup' },
      { c: '\u{1F375}', n: 'tea' },
      { c: '\u{1F37D}\uFE0F', n: 'meal food plate' },
      { c: '\u{1F355}', n: 'pizza' },
      { c: '\u{1F354}', n: 'burger' },
      { c: '\u{1F35C}', n: 'noodles ramen' },
      { c: '\u{1F363}', n: 'sushi' },
      { c: '\u{1F382}', n: 'cake birthday' },
      { c: '\u{1F36A}', n: 'cookie' },
      { c: '\u{1F34E}', n: 'apple fruit' },
      { c: '\u{1F34C}', n: 'banana' },
      { c: '\u{1F966}', n: 'vegetable broccoli' },
    ],
  },
  {
    id: 'activity',
    label: 'Activity',
    items: [
      { c: '\u{1F3C6}', n: 'trophy win' },
      { c: '\u{1F3C5}', n: 'medal award' },
      { c: '\u{1F947}', n: 'gold medal first' },
      { c: '\u26BD', n: 'football soccer' },
      { c: '\u{1F3C0}', n: 'basketball' },
      { c: '\u{1F3BE}', n: 'tennis' },
      { c: '\u{1F3C3}', n: 'run running' },
      { c: '\u{1F6B4}', n: 'bike cycling' },
      { c: '\u{1F3B5}', n: 'music note' },
      { c: '\u{1F3AC}', n: 'film movie' },
      { c: '\u{1F3A8}', n: 'art palette design' },
      { c: '\u{1F9E9}', n: 'puzzle piece' },
      { c: '\u{1F3B2}', n: 'dice' },
      { c: '\u{1F3AE}', n: 'game controller' },
    ],
  },
  {
    id: 'travel',
    label: 'Travel',
    items: [
      { c: '\u2708\uFE0F', n: 'plane flight travel' },
      { c: '\u{1F697}', n: 'car' },
      { c: '\u{1F682}', n: 'train' },
      { c: '\u{1F6B2}', n: 'bicycle' },
      { c: '\u{1F6A2}', n: 'ship boat' },
      { c: '\u{1F3E0}', n: 'house home' },
      { c: '\u{1F3E2}', n: 'office building work' },
      { c: '\u{1F3D7}\uFE0F', n: 'construction site' },
      { c: '\u{1F5FA}\uFE0F', n: 'map' },
      { c: '\u{1F9ED}', n: 'compass direction' },
      { c: '\u{1F3D6}\uFE0F', n: 'beach holiday' },
      { c: '\u26F0\uFE0F', n: 'mountain' },
      { c: '\u{1F3D9}\uFE0F', n: 'city' },
      { c: '\u{1F6A9}', n: 'flag' },
    ],
  },
  {
    id: 'objects',
    label: 'Objects',
    items: [
      { c: '\u{1F4BB}', n: 'laptop computer' },
      { c: '\u{1F5A5}\uFE0F', n: 'desktop monitor' },
      { c: '\u{1F4F1}', n: 'phone mobile' },
      { c: '\u2328\uFE0F', n: 'keyboard' },
      { c: '\u{1F5B1}\uFE0F', n: 'mouse' },
      { c: '\u{1F4BE}', n: 'disk save' },
      { c: '\u{1F50B}', n: 'battery' },
      { c: '\u{1F50C}', n: 'plug power' },
      { c: '\u{1F527}', n: 'wrench fix tool' },
      { c: '\u{1F528}', n: 'hammer build' },
      { c: '\u2699\uFE0F', n: 'gear settings' },
      { c: '\u{1F511}', n: 'key access' },
      { c: '\u{1F4A3}', n: 'bomb risk' },
      { c: '\u{1F52C}', n: 'microscope research' },
      { c: '\u{1F4F7}', n: 'camera photo' },
      { c: '\u{1F3A4}', n: 'microphone record' },
      { c: '\u{1F4DA}', n: 'books library' },
      { c: '\u{1F58A}\uFE0F', n: 'pen write' },
      { c: '\u2702\uFE0F', n: 'scissors cut' },
      { c: '\u{1F5D1}\uFE0F', n: 'trash delete' },
    ],
  },
  {
    id: 'symbols',
    label: 'Symbols',
    items: [
      { c: '\u2705', n: 'check tick done' },
      { c: '\u274C', n: 'cross no wrong' },
      { c: '\u26A0\uFE0F', n: 'warning caution' },
      { c: '\u2139\uFE0F', n: 'info' },
      { c: '\u2753', n: 'question help' },
      { c: '\u2B55', n: 'circle red ring' },
      { c: '\u{1F7E2}', n: 'circle green' },
      { c: '\u{1F7E1}', n: 'circle yellow' },
      { c: '\u{1F535}', n: 'circle blue' },
      { c: '\u{1F7E3}', n: 'circle purple' },
      { c: '\u{1F534}', n: 'circle red' },
      { c: '\u2B06\uFE0F', n: 'arrow up' },
      { c: '\u2B07\uFE0F', n: 'arrow down' },
      { c: '\u27A1\uFE0F', n: 'arrow right' },
      { c: '\u2B05\uFE0F', n: 'arrow left' },
      { c: '\u267B\uFE0F', n: 'recycle loop' },
      { c: '\u{1F504}', n: 'refresh sync' },
      { c: '\u{1F195}', n: 'new' },
    ],
  },
]

const RECENT_KEY = 'consona.rowIcons.recent'
const RECENT_MAX = 12

function readRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string').slice(0, RECENT_MAX) : []
  } catch {
    return []
  }
}

function writeRecent(icon: string): void {
  try {
    const next = [icon, ...readRecent().filter((v) => v !== icon)].slice(0, RECENT_MAX)
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // A private window with storage turned off still gets a picker, just without memory.
  }
}

const ALL_EMOJI = EMOJI_GROUPS.flatMap((g) => g.items)

/** The one picker, used by a card's menu and by the table's row actions. */
export function RowIconPicker({
  onPick,
  clearLabel = 'No icon',
}: {
  readonly onPick: (icon: string | null) => void
  readonly clearLabel?: string
}) {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string>('work')
  const [recent, setRecent] = useState<string[]>(() => readRecent())
  const q = query.trim().toLowerCase()
  const pick = (icon: string | null) => {
    if (icon) {
      writeRecent(icon)
      setRecent(readRecent())
    }
    onPick(icon)
  }
  const searched = q === '' ? null : ALL_EMOJI.filter((item) => item.n.includes(q)).slice(0, 60)
  const active = EMOJI_GROUPS.find((g) => g.id === group) ?? EMOJI_GROUPS[0]
  const shown = searched ?? active?.items ?? []
  const iconNames = ROW_GLYPHS.filter((g) => q === '' || g.includes(q))
  const iconTab = group === 'icons'
  return (
    <span className="page-db__icon-picker">
      <input
        className="page-db__icon-search"
        type="search"
        aria-label="Search icons"
        placeholder="Search icons"
        value={query}
        onChange={(e) => {
          setQuery(e.currentTarget.value)
        }}
      />
      <span className="page-db__icon-cats" role="tablist" aria-label="Icon categories">
        {EMOJI_GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={q === '' && g.id === active?.id}
            className="page-db__icon-cat"
            onClick={() => {
              setQuery('')
              setGroup(g.id)
            }}
          >
            {g.label}
          </button>
        ))}
        <button
          key="icons"
          type="button"
          role="tab"
          aria-selected={q === '' && iconTab}
          className="page-db__icon-cat"
          onClick={() => {
            setQuery('')
            setGroup('icons')
          }}
        >
          Icons
        </button>
      </span>
      {q === '' && !iconTab && recent.length > 0 ? (
        <span className="page-db__icon-recent">
          <span className="page-db__icon-label">Recently used</span>
          <span className="page-db__icon-grid">
            {recent.map((icon) => (
              <button
                key={`recent-${icon}`}
                type="button"
                role="menuitem"
                aria-label={`Row icon ${icon}`}
                onClick={() => pick(icon)}
              >
                {rowIconNode(icon, 16)}
              </button>
            ))}
          </span>
        </span>
      ) : null}
      {!iconTab || q !== '' ? (
        <span className="page-db__icon-grid">
          {shown.map((item) => (
            <button
              key={`${item.c}${item.n}`}
              type="button"
              role="menuitem"
              aria-label={`Row icon ${item.n}`}
              title={item.n}
              onClick={() => pick(item.c)}
            >
              {item.c}
            </button>
          ))}
        </span>
      ) : null}
      {iconTab || q !== '' ? (
        <span className="page-db__icon-grid">
          {iconNames.map((icon) => (
            <button
              key={icon}
              type="button"
              role="menuitem"
              aria-label={`Row icon ${icon}`}
              title={icon}
              onClick={() => pick(icon)}
            >
              {rowIconNode(icon, 16)}
            </button>
          ))}
        </span>
      ) : null}
      <span className="page-db__icon-foot">
        <button type="button" role="menuitem" className="page-db__icon-clear" onClick={() => pick(null)}>
          {clearLabel}
        </button>
        <button
          type="button"
          role="menuitem"
          className="page-db__icon-clear page-db__icon-random"
          onClick={() => {
            const all = ALL_EMOJI.length > 0 ? ALL_EMOJI : []
            if (all.length === 0) return
            pick(all[Math.floor(Math.random() * all.length)]?.c ?? null)
          }}
        >
          Random
        </button>
      </span>
    </span>
  )
}

/**
 * A menu entry that opens the icon picker as its own popover.
 *
 * The picker keeps one job, so a menu that also holds Open, Duplicate and Delete puts only this line inside its own
 * box and lets the picker sit beside it, rather than stacking unrelated actions under a grid of emoji.
 */
export function RowIconMenuItem({
  icon,
  onPick,
  label = 'Icon',
}: {
  readonly icon?: string | null
  readonly onPick: (icon: string | null) => void
  readonly label?: string
}) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  const button = useRef<HTMLButtonElement | null>(null)
  return (
    <span className="page-db__icon-menu-item">
      <button
        type="button"
        role="menuitem"
        ref={button}
        aria-haspopup="menu"
        aria-expanded={open}
        className="page-db__icon-menu-btn"
        onClick={() => {
          // Fixed beside the menu item: a table row and a card both clip their overflow.
          const box = button.current?.getBoundingClientRect()
          setAt(box ? { top: box.top, left: box.right + 6 } : null)
          setOpen((was) => !was)
        }}
      >
        {icon ? (
          <span className="page-db__icon-menu-glyph" aria-hidden="true">
            {rowIconNode(icon, 14)}
          </span>
        ) : null}
        {label}
      </button>
      {open ? (
        <span
          className="page-db__icon-pop"
          role="menu"
          style={at ? { position: 'fixed', top: at.top, left: at.left } : undefined}
        >
          <RowIconPicker
            onPick={(next) => {
              setOpen(false)
              onPick(next)
            }}
          />
        </span>
      ) : null}
    </span>
  )
}

/** A row's icon with the picker behind it, for surfaces that have no menu of their own, such as a table cell. */
export function RowIconButton({
  icon,
  label,
  onPick,
}: {
  readonly icon: string | null | undefined
  readonly label: string
  readonly onPick: (icon: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  const root = useRef<HTMLSpanElement | null>(null)
  const button = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return
    const down = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (!root.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('mousedown', down)
    return () => {
      document.removeEventListener('mousedown', down)
    }
  }, [open])

  return (
    <span className="page-db__row-icon-wrap" ref={root}>
      <button
        type="button"
        className="page-db__icon-btn page-db__row-icon-btn"
        ref={button}
        data-empty={icon ? undefined : 'true'}
        aria-label={icon ? `Change icon for ${label}` : `Add an icon for ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          // Fixed to the button's box: a table cell clips its overflow, so an absolutely placed popover is cut off.
          const box = button.current?.getBoundingClientRect()
          setAt(box ? { top: box.bottom + 4, left: box.left } : null)
          setOpen((was) => !was)
        }}
      >
        {icon ? rowIconNode(icon, 12) : '+'}
      </button>
      {open ? (
        <span
          className="page-db__icon-pop"
          role="menu"
          style={at ? { position: 'fixed', top: at.top, left: at.left } : undefined}
        >
          <RowIconPicker
            onPick={(next) => {
              setOpen(false)
              onPick(next)
            }}
          />
        </span>
      ) : null}
    </span>
  )
}
