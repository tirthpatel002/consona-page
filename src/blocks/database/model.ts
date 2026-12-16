import * as z from 'zod/mini'
import { newId } from '../../database/schema'

/** Persisted props: only the id of the database. The rows and views live in the database store, not in the page. */
export const databaseBlockSchema = z.object({
  databaseId: z.string().check(z.minLength(1, 'A database id is required'), z.maxLength(64)),
  /** Run to the page's edges instead of sitting inside the text column. Off by default. */
  fullWidth: z.optional(z.boolean()),
})
export type DatabaseBlockProps = z.infer<typeof databaseBlockSchema>

export const databaseBlockTemplate = (): DatabaseBlockProps => ({ databaseId: newId('db'), fullWidth: false })
