import * as z from 'zod/mini'
import { isJsonObject, type JsonObject } from '../../editor/core'

export const CUSTOM_BLOCK_MIN_HEIGHT = 80
export const CUSTOM_BLOCK_MAX_HEIGHT = 1200

export function clampCustomBlockHeight(height: number): number {
  if (!Number.isFinite(height)) return 240
  return Math.round(Math.min(CUSTOM_BLOCK_MAX_HEIGHT, Math.max(CUSTOM_BLOCK_MIN_HEIGHT, height)))
}

const VALID_KIND = /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/

export const customBlockSchema = z.object({
  kind: z
    .string()
    .check(
      z.minLength(1, 'Custom block kind is required'),
      z.maxLength(120),
      z.regex(VALID_KIND, 'Custom block kind must be a safe identifier'),
    ),
  title: z.optional(z.string().check(z.maxLength(200))),
  config: z._default(
    z.custom<JsonObject>((v) => isJsonObject(v)),
    {},
  ),
  height: z.optional(z.number().check(z.minimum(CUSTOM_BLOCK_MIN_HEIGHT), z.maximum(CUSTOM_BLOCK_MAX_HEIGHT))),
})

export type CustomBlockProps = z.infer<typeof customBlockSchema>

export const customBlockTemplate = (kind = 'widget'): CustomBlockProps => ({
  kind,
  title: '',
  config: {},
})
