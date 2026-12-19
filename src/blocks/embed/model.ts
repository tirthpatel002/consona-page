import * as z from 'zod/mini'

/** Only a real http(s) address can be framed; anything else is refused before it is stored. */
export const isEmbeddableUrl = (value: string): boolean => {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export const embedSchema = z.object({
  url: z.string().check(
    z.maxLength(2048),
    z.refine((v) => v === '' || isEmbeddableUrl(v), {
      message: 'Embed URL must be empty or an http(s) address.',
    }),
  ),
})

export type EmbedProps = z.infer<typeof embedSchema>

export const embedTemplate = (): EmbedProps => ({ url: '' })
