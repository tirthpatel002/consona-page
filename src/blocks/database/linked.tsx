import { useEffect, useState } from 'react'
import * as z from 'zod/mini'
import { blockPlugin, defineBlock } from '../../editor/core'
import { DatabaseView } from '../../database/ui/DatabaseView'
import { useDatabaseHost, type DatabaseHost } from '../../database/ui/host'
import { Select } from '../../database/ui/select'

export const linkedDatabaseSchema = z.object({
  /** The database shown. Empty until the writer picks one. */
  databaseId: z.string().check(z.maxLength(64)),
  /** The view this block opens on. Filters and sorts of that view apply here. */
  viewId: z.optional(z.string().check(z.maxLength(64))),
})
export type LinkedDatabaseProps = z.infer<typeof linkedDatabaseSchema>

interface Choice {
  readonly id: string
  readonly title: string
}

function Picker({ host, onPick }: { readonly host: DatabaseHost; readonly onPick: (id: string) => void }) {
  const [choices, setChoices] = useState<readonly Choice[] | null>(null)
  useEffect(() => {
    let alive = true
    void host.store.listDatabases().then(async (list) => {
      const full = await Promise.all(list.map((s) => host.store.getDatabase(s.id)))
      if (alive) setChoices(full.flatMap((d) => (d ? [{ id: d.id, title: d.schema.title }] : [])))
    })
    return () => {
      alive = false
    }
  }, [host])
  return (
    <div className="page-db page-db--linked-pick" role="group" aria-label="Link a database">
      <span className="page-db__muted">Link to a database</span>
      {choices === null ? (
        <span className="page-db__muted">Loading…</span>
      ) : choices.length === 0 ? (
        <span className="page-db__muted">There are no databases yet. Add a database block first.</span>
      ) : (
        <Select
          aria-label="Database to link"
          value=""
          onChange={(e) => {
            if (e.currentTarget.value) onPick(e.currentTarget.value)
          }}
        >
          <option value="">Choose a database…</option>
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title || 'Untitled database'}
            </option>
          ))}
        </Select>
      )}
    </div>
  )
}

export const linkedDatabaseBlock = defineBlock<LinkedDatabaseProps>({
  type: 'linked_database',
  title: 'Linked view of database',
  description: 'Show a view of a database that lives elsewhere',
  presentation: { feedback: 'shell' },
  keywords: ['linked', 'view', 'database', 'embed', 'reference'],
  schema: linkedDatabaseSchema,
  template: () => ({ databaseId: '' }),
  ops: {
    write: true,
    hint: 'databaseId: id of an existing database; viewId (optional): the view to open on',
    brief: (props) => `Linked database ${props.databaseId || '(none yet)'}`,
  },
  render: (props, { editable, update }) => <LinkedDatabase props={props} editable={editable} update={update} />,
})

function LinkedDatabase({
  props,
  editable,
  update,
}: {
  readonly props: LinkedDatabaseProps
  readonly editable: boolean
  readonly update: (next: LinkedDatabaseProps) => unknown
}) {
  const host = useDatabaseHost()
  if (!host) return <div className="page-block__shell page-db page-db--missing">Databases need a database host.</div>
  return (
    <div className="page-block__shell page-db-block">
      {props.databaseId === '' ? (
        editable ? (
          <Picker
            host={host}
            onPick={(id) => {
              update({ ...props, databaseId: id })
            }}
          />
        ) : (
          <div className="page-db page-db--missing">No database linked.</div>
        )
      ) : (
        <DatabaseView
          key={props.databaseId}
          databaseId={props.databaseId}
          host={host}
          initialViewId={props.viewId}
          readOnly={!editable}
          onViewChange={(viewId) => {
            if (editable) update({ ...props, viewId: viewId ?? undefined })
          }}
        />
      )}
    </div>
  )
}

export const linkedDatabasePlugin = blockPlugin(linkedDatabaseBlock)
