import * as z from 'zod/mini'

/** A page block stores only the id of the page it shows; the title and body stay in the page tree. */
export const pageBlockSchema = z.object({
  pageId: z.string().check(z.maxLength(200)),
})

export type PageBlockProps = z.infer<typeof pageBlockSchema>

export const pageBlockTemplate = (): PageBlockProps => ({ pageId: '' })
