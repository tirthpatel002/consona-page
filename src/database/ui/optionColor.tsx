import { useState } from 'react'
import { ColorPicker, Popover, type ColorChoice } from '../../editor/core'
import { BACKGROUND_COLORS } from '../../plugins/formatting/colors'
import { COLORS, type Color, type SelectOption } from '../types'

/**
 * Option colours are the editor's own ColorPicker wearing the highlight palette the app already ships, so a tag in a
 * table and a highlight in a page come from one set of colours rather than two.
 */
export const OPTION_COLORS: readonly ColorChoice[] = BACKGROUND_COLORS

/** The database colour name behind a palette swatch. */
export function colorNameFor(value: string | null): Color {
  if (!value) return 'default'
  const name = (OPTION_COLORS.find((color) => color.value === value)?.name ?? '').toLowerCase()
  return (COLORS as readonly string[]).includes(name) ? (name as Color) : 'default'
}

/** The swatch colour for a database colour name. */
export function colorValueFor(color: Color): string | null {
  return OPTION_COLORS.find((choice) => choice.name.toLowerCase() === color)?.value ?? null
}

/**
 * An option chip that is its own colour control: the chip shows the colour, and clicking it opens the picker on that
 * option. No separate swatch sits beside it.
 */
export function OptionColorChip({
  option,
  onChange,
}: {
  readonly option: SelectOption
  readonly onChange: (color: Color) => void
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  return (
    <>
      <button
        type="button"
        className={`page-db__chip page-db__chip--${option.color} page-db__chip--control`}
        aria-label={`Colour for ${option.name}`}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        onClick={(event) => {
          setAnchor(event.currentTarget.getBoundingClientRect())
        }}
      >
        {option.name}
      </button>
      {anchor ? (
        <Popover
          anchor={anchor}
          onClose={() => {
            setAnchor(null)
          }}
          label="Option colour"
        >
          <ColorPicker
            label="Option colour"
            colors={OPTION_COLORS}
            current={colorValueFor(option.color)}
            onPick={(value) => {
              onChange(colorNameFor(value))
              setAnchor(null)
            }}
          />
        </Popover>
      ) : null}
    </>
  )
}
