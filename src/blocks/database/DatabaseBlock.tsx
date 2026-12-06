import { useEffect, useState } from 'react'
import { DatabaseView } from '../../database/ui/DatabaseView'
import { useDatabaseHost } from '../../database/ui/host'

/** Makes sure the block's database exists (a fresh block names a database that is created on first view), then shows it. */
export function DatabaseBlock({ databaseId }: { readonly databaseId: string }) {
  const host = useDatabaseHost()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!host) return
    let alive = true
    void (async () => {
      if (!(await host.store.getDatabase(databaseId))) {
        try {
          await host.engine.createDatabase({ id: databaseId })
        } catch {
          // Another view of the same id created it first. Showing it is the right result.
        }
      }
      if (alive) setReady(true)
    })()
    return () => {
      alive = false
    }
  }, [host, databaseId])

  if (!host) {
    return (
      <div className="page-block__shell page-db page-db--missing" role="note">
        Databases need a database host. See docs/DATABASE.md.
      </div>
    )
  }
  return (
    <div className="page-block__shell page-db-block">
      {ready ? (
        <DatabaseView databaseId={databaseId} host={host} />
      ) : (
        <div className="page-db page-db--loading">Loading…</div>
      )}
    </div>
  )
}
