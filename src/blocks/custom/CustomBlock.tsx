import { Box } from 'lucide-react'
import { safeParse } from 'zod/v4/core'
import type { JsonObject } from '../../editor/core'
import { useResolvedCustomBlockRenderer, type CustomBlockHost } from './host'
import { clampCustomBlockHeight, customBlockSchema, type CustomBlockProps } from './model'
import './custom.css'

export interface CustomBlockViewProps {
  readonly kind: string
  readonly title?: string
  readonly config: JsonObject
  readonly height?: number
  readonly editable: boolean
  readonly host?: CustomBlockHost
  readonly onUpdate?: (next: CustomBlockProps) => boolean
}

/**
 * Renders a host-registered custom widget/surface for `kind`, or a strictly fail-closed fallback card
 * whenever no trusted renderer is registered or props fail validation.
 */
export function CustomBlock({ kind, title, config, height, editable, host, onUpdate }: CustomBlockViewProps) {
  const parsed = safeParse(customBlockSchema, {
    kind,
    ...(title !== undefined ? { title } : {}),
    config,
    ...(height !== undefined ? { height } : {}),
  })
  const resolvedKind = parsed.success ? parsed.data.kind : ''
  const renderer = useResolvedCustomBlockRenderer(resolvedKind, host)

  if (!parsed.success) {
    return (
      <div
        className="page-custom-block page-custom-block--fallback page-block__shell"
        role="note"
        data-fail-closed="invalid"
      >
        <div className="page-custom-block__fallback-head">
          <Box size={16} aria-hidden="true" />
          <span className="page-custom-block__fallback-title">Invalid custom block</span>
        </div>
        <p className="page-custom-block__fallback-msg">
          This custom block has invalid configuration and was not rendered.
        </p>
      </div>
    )
  }

  const valid = parsed.data
  const containerStyle =
    valid.height !== undefined ? { minHeight: `${String(clampCustomBlockHeight(valid.height))}px` } : undefined

  if (!renderer) {
    return (
      <div
        className="page-custom-block page-custom-block--fallback page-block__shell"
        style={containerStyle}
        role="note"
        data-custom-kind={valid.kind}
        data-fail-closed="unregistered"
      >
        <div className="page-custom-block__fallback-head">
          <Box size={16} aria-hidden="true" />
          <span className="page-custom-block__fallback-title">{valid.title || 'Custom block'}</span>
          <span className="page-custom-block__kind-badge">{valid.kind}</span>
        </div>
        <p className="page-custom-block__fallback-msg">No renderer registered for “{valid.kind}”.</p>
      </div>
    )
  }

  const updateProps = (patch: Partial<CustomBlockProps>): boolean => {
    if (!editable || !onUpdate) return false
    const merged: CustomBlockProps = {
      ...valid,
      ...patch,
    }
    const check = safeParse(customBlockSchema, merged)
    if (!check.success) return false
    return onUpdate(check.data)
  }

  const updateConfig = (nextConfig: JsonObject): boolean => updateProps({ config: nextConfig })

  return (
    <div className="page-custom-block page-block__shell" style={containerStyle} data-custom-kind={valid.kind}>
      {valid.title ? (
        <div className="page-custom-block__header">
          <span className="page-custom-block__title">{valid.title}</span>
          <span className="page-custom-block__kind-badge">{valid.kind}</span>
        </div>
      ) : null}
      <div className="page-custom-block__body">
        {renderer({
          kind: valid.kind,
          title: valid.title,
          config: valid.config,
          height: valid.height,
          editable,
          onUpdateConfig: updateConfig,
          onUpdateProps: updateProps,
        })}
      </div>
    </div>
  )
}
