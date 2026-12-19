import {
  ArrowDownAZ,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpAZ,
  AtSign,
  BadgeCheck,
  Calculator,
  Calendar,
  CheckSquare,
  ChevronDown,
  Clock,
  Copy,
  EyeOff,
  File as FileIcon,
  Hash,
  Layers,
  Link as LinkIcon,
  Link2,
  ListChecks,
  ListFilter,
  ListTodo,
  MapPin,
  MousePointerClick,
  Pencil,
  Phone,
  Pin,
  Plus,
  Sigma,
  Trash2,
  Type,
  User,
  UserCheck,
  UserPlus,
  WrapText,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { DatabaseStep } from '../engine'
import { propertyType } from '../properties'
import { calculationsFor } from '../query'
import { PROPERTY_TYPES, type Calculation, type Property, type PropertyType, type SortRule, type View } from '../types'
import { setColumnVisible, setColumnWrap, type ColumnState } from './model'
import { Popover } from '../../editor/core'
import { Select } from './select'

const s = 15

/** An icon per property type, so a column header says what it holds without reading. */
export const PROPERTY_ICON: Readonly<Record<PropertyType, ReactNode>> = {
  title: <Type size={s} />,
  text: <Type size={s} />,
  number: <Hash size={s} />,
  select: <ChevronDown size={s} />,
  multi_select: <ListChecks size={s} />,
  status: <ListTodo size={s} />,
  date: <Calendar size={s} />,
  checkbox: <CheckSquare size={s} />,
  url: <LinkIcon size={s} />,
  email: <AtSign size={s} />,
  phone: <Phone size={s} />,
  files: <FileIcon size={s} />,
  created_time: <Clock size={s} />,
  last_edited_time: <Clock size={s} />,
  person: <User size={s} />,
  created_by: <UserPlus size={s} />,
  last_edited_by: <UserCheck size={s} />,
  unique_id: <Hash size={s} />,
  formula: <Sigma size={s} />,
  relation: <Link2 size={s} />,
  rollup: <Sigma size={s} />,
  place: <MapPin size={s} />,
  button: <MousePointerClick size={s} />,
  verification: <BadgeCheck size={s} />,
}

/** Everyday types offered straight from the "+" menu. The rest live under "More options". */
const QUICK_TYPES: readonly PropertyType[] = [
  'text',
  'number',
  'select',
  'multi_select',
  'status',
  'date',
  'checkbox',
  'url',
  'email',
  'phone',
  'files',
  'place',
]

const uniqueName = (base: string, taken: readonly Property[]): string => {
  const names = new Set(taken.map((p) => p.name.toLowerCase()))
  let name = base
  for (let n = 2; names.has(name.toLowerCase()); n++) name = `${base} ${String(n)}`
  return name
}

const newPropId = (): string => `p${Math.random().toString(36).slice(2, 10)}`

/** The "+" at the end of the table header: pick a type and the column appears, ready to rename. */
export function AddPropertyMenu({
  properties,
  onEdit,
  onMore,
}: {
  readonly properties: readonly Property[]
  readonly onEdit: (steps: readonly DatabaseStep[]) => void
  readonly onMore?: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="New property"
      align="end"
      trigger={({ toggle }) => (
        <button
          type="button"
          className="page-db__icon-btn page-db__add-col"
          aria-label="Add a property"
          aria-expanded={open}
          title="Add a property"
          onClick={toggle}
        >
          <Plus size={16} />
        </button>
      )}
    >
      <p className="page-db__pop-title">Add a property. What kind of information is it?</p>
      <ul className="page-db__menu" role="menu">
        {QUICK_TYPES.map((type) => (
          <li key={type}>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onEdit([
                  { op: 'addProperty', id: newPropId(), name: uniqueName(propertyType(type).label, properties), type },
                ])
              }}
            >
              {PROPERTY_ICON[type]} {propertyType(type).label}
            </button>
          </li>
        ))}
        {onMore ? (
          <li>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onMore()
              }}
            >
              <Sigma size={s} /> Formula, relation and more…
            </button>
          </li>
        ) : null}
      </ul>
    </Popover>
  )
}

/** Click a column name to rename, edit, change type, sort, filter, group, calculate, freeze, wrap, duplicate, hide or delete it. */
export function PropertyHeaderMenu({
  column,
  columnIndex,
  columns,
  allColumns,
  properties,
  view,
  locked,
  onEdit,
  onEditProperty,
  onFilterBy,
  onGroupBy,
  onCalculate,
  children,
}: {
  readonly column: ColumnState
  readonly columnIndex?: number
  readonly columns: readonly ColumnState[]
  readonly allColumns?: readonly ColumnState[]
  readonly properties: readonly Property[]
  readonly view: View
  readonly locked: boolean
  readonly onEdit: (steps: readonly DatabaseStep[]) => void
  readonly onEditProperty?: (propertyId: string) => void
  readonly onFilterBy?: (property: Property) => void
  readonly onGroupBy?: (property: Property) => void
  readonly onCalculate?: (propertyId: string, fn: Calculation) => void
  readonly children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const p = column.source ?? column.property
  const baseColumns = allColumns ?? columns
  const wrapped = column.wrap ?? view.wrapCells
  const index = properties.findIndex((x) => x.id === p.id)
  const visIndex = columnIndex ?? columns.findIndex((c) => c.property.id === p.id)
  const frozenHere = visIndex >= 0 && view.frozenColumns === visIndex + 1
  const changeableTypes = PROPERTY_TYPES.filter((t) => t !== 'title' && t !== 'relation' && t !== 'rollup')
  const calcs = calculationsFor(column.property.type)
  const currentCalc = view.calculations[p.id] ?? 'none'
  const sortBy = (direction: SortRule['direction']) => {
    setOpen(false)
    onEdit([{ op: 'updateView', id: view.id, changes: { sorts: [{ property: p.id, direction }] } }])
  }
  const insert = (offset: 0 | 1) => {
    setOpen(false)
    const id = newPropId()
    onEdit([
      { op: 'addProperty', id, name: uniqueName('Property', properties), type: 'text' },
      { op: 'reorderProperty', id, toIndex: index + offset },
    ])
  }
  const hide = () => {
    setOpen(false)
    onEdit([
      {
        op: 'updateView',
        id: view.id,
        changes: {
          columns: setColumnVisible(baseColumns, p.id, false),
        },
      },
    ])
  }
  const toggleWrap = () => {
    setOpen(false)
    onEdit([
      {
        op: 'updateView',
        id: view.id,
        changes: {
          columns: setColumnWrap(baseColumns, p.id, !wrapped),
        },
      },
    ])
  }
  const freezeUpTo = () => {
    setOpen(false)
    onEdit([
      {
        op: 'updateView',
        id: view.id,
        changes: { frozenColumns: frozenHere ? 0 : Math.max(0, visIndex + 1) },
      },
    ])
  }
  const duplicate = () => {
    setOpen(false)
    if (p.type === 'title') return
    const id = newPropId()
    onEdit([
      {
        op: 'addProperty',
        id,
        name: uniqueName(`${p.name} copy`, properties),
        type: p.type,
        config: p.config as Record<string, unknown>,
      },
      { op: 'reorderProperty', id, toIndex: index + 1 },
    ])
  }
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label={`${p.name} options`}
      trigger={({ toggle }) => (
        <button
          type="button"
          className="page-db__th-btn"
          aria-expanded={open}
          aria-label={`${p.name} column options`}
          onClick={toggle}
        >
          {children}
        </button>
      )}
    >
      <input
        className="page-db__input page-db__pop-input"
        aria-label={`Rename column ${p.name}`}
        defaultValue={p.name}
        disabled={locked}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={(e) => {
          const next = e.currentTarget.value.trim()
          if (next && next !== p.name) onEdit([{ op: 'renameProperty', id: p.id, name: next }])
        }}
      />
      {!locked && p.type !== 'title' ? (
        <div className="page-db__pop-row">
          <span className="page-db__muted">Type</span>
          <Select
            aria-label={`Change type of ${p.name}`}
            value={p.type}
            onChange={(e) => {
              const nextType = e.currentTarget.value as PropertyType
              if (nextType !== p.type) {
                setOpen(false)
                onEdit([{ op: 'changePropertyType', id: p.id, type: nextType }])
              }
            }}
          >
            {changeableTypes.map((t) => (
              <option key={t} value={t}>
                {propertyType(t).label}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      <ul className="page-db__menu" role="menu">
        {!locked && onEditProperty ? (
          <li>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onEditProperty(p.id)
              }}
            >
              <Pencil size={s} /> Edit property
            </button>
          </li>
        ) : null}
        <li>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              sortBy('asc')
            }}
          >
            <ArrowUpAZ size={s} /> Sort ascending
          </button>
        </li>
        <li>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              sortBy('desc')
            }}
          >
            <ArrowDownAZ size={s} /> Sort descending
          </button>
        </li>
        {onFilterBy ? (
          <li>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onFilterBy(column.property)
              }}
            >
              <ListFilter size={s} /> Filter by column
            </button>
          </li>
        ) : null}
        {!locked && p.type !== 'files' ? (
          <li>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                if (onGroupBy) onGroupBy(p)
                else
                  onEdit([
                    {
                      op: 'updateView',
                      id: view.id,
                      changes: { group: { property: p.id, hideEmpty: false, order: [], hidden: [] } },
                    },
                  ])
              }}
            >
              <Layers size={s} /> Group by column
            </button>
          </li>
        ) : null}
        {!locked && calcs.length > 1 ? (
          <li className="page-db__menu-inline">
            <Calculator size={s} aria-hidden="true" />
            <Select
              aria-label={`Calculate ${p.name} from menu`}
              value={currentCalc}
              onChange={(e) => {
                const fn = e.currentTarget.value as Calculation
                setOpen(false)
                if (onCalculate) onCalculate(p.id, fn)
                else
                  onEdit([
                    {
                      op: 'updateView',
                      id: view.id,
                      changes: { calculations: { ...view.calculations, [p.id]: fn } },
                    },
                  ])
              }}
            >
              {calcs.map((fn) => (
                <option key={fn} value={fn}>
                  {fn === 'none' ? 'Calculate: None' : `Calculate: ${fn.replace(/_/g, ' ')}`}
                </option>
              ))}
            </Select>
          </li>
        ) : null}
        {locked ? null : (
          <>
            <li>
              <button type="button" role="menuitem" onClick={freezeUpTo}>
                <Pin size={s} /> {frozenHere ? 'Unfreeze columns' : 'Freeze up to this column'}
              </button>
            </li>
            <li>
              <button type="button" role="menuitem" onClick={toggleWrap}>
                <WrapText size={s} /> {wrapped ? 'Stop wrapping column' : 'Wrap column'}
              </button>
            </li>
            <li>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  insert(0)
                }}
              >
                <ArrowLeftToLine size={s} /> Insert left
              </button>
            </li>
            <li>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  insert(1)
                }}
              >
                <ArrowRightToLine size={s} /> Insert right
              </button>
            </li>
            {p.type === 'title' ? null : (
              <>
                {p.type !== 'relation' && p.type !== 'rollup' ? (
                  <li>
                    <button type="button" role="menuitem" onClick={duplicate}>
                      <Copy size={s} /> Duplicate property
                    </button>
                  </li>
                ) : null}
                <li>
                  <button type="button" role="menuitem" onClick={hide}>
                    <EyeOff size={s} /> Hide in view
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    role="menuitem"
                    className="is-danger"
                    onClick={() => {
                      setOpen(false)
                      onEdit([{ op: 'removeProperty', id: p.id }])
                    }}
                  >
                    <Trash2 size={s} /> Delete property
                  </button>
                </li>
              </>
            )}
          </>
        )}
      </ul>
    </Popover>
  )
}
