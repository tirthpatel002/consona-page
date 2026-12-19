import { useEffect, useState } from 'react'
import { Popover } from '../../editor/core'
import { BannerPicker } from './BannerPicker'
import { IconPicker } from './IconPicker'
import {
  loadBannerRecord,
  onBannerChange,
  saveBannerRecord,
  type BannerFill,
  type PageBannerStore,
} from './bannerModel'

/**
 * Cover and icon controls in the page itself, immediately above the title, ghost buttons revealed on hover.
 *
 * They write the same record the banner chrome reads, and signal the change so the cover appears without a reload.
 */
export function PageTitleGhosts({
  documentId,
  store,
}: {
  readonly documentId: string
  readonly store?: PageBannerStore
}) {
  return <PageTitleGhostsInner key={documentId} documentId={documentId} store={store} />
}

function PageTitleGhostsInner({
  documentId,
  store,
}: {
  readonly documentId: string
  readonly store?: PageBannerStore
}) {
  const [record, setRecord] = useState(() => loadBannerRecord(documentId, store))
  const [coverAnchor, setCoverAnchor] = useState<DOMRect | null>(null)
  const [iconAnchor, setIconAnchor] = useState<DOMRect | null>(null)

  useEffect(() => {
    return onBannerChange(documentId, () => {
      setRecord(loadBannerRecord(documentId, store))
    })
  }, [documentId, store])

  const write = (next: { banner?: BannerFill | null; emoji?: string | null; icon?: string | null }) => {
    saveBannerRecord(
      documentId,
      {
        ...record,
        ...(next.banner === undefined ? {} : { banner: next.banner }),
        ...(next.emoji === undefined ? {} : { emoji: next.emoji }),
        ...(next.icon === undefined ? {} : { icon: next.icon }),
      },
      store,
    )
    setRecord(loadBannerRecord(documentId, store))
  }

  return (
    <div className="page-title-ghosts">
      <button
        type="button"
        className="page-title-ghosts__btn"
        onClick={(event) => {
          setCoverAnchor(event.currentTarget.getBoundingClientRect())
        }}
      >
        {record.banner ? 'Change cover' : 'Add cover'}
      </button>
      <button
        type="button"
        className="page-title-ghosts__btn"
        onClick={(event) => {
          setIconAnchor(event.currentTarget.getBoundingClientRect())
        }}
      >
        {record.emoji || record.icon ? 'Change icon' : 'Add icon'}
      </button>
      {coverAnchor && (
        <BannerPicker
          anchor={coverAnchor}
          onClose={() => {
            setCoverAnchor(null)
          }}
          onSelect={(banner) => {
            write({ banner })
            setCoverAnchor(null)
          }}
        />
      )}
      {iconAnchor && (
        <Popover
          anchor={iconAnchor}
          onClose={() => {
            setIconAnchor(null)
          }}
          label="Icon"
        >
          <IconPicker
            currentEmoji={record.emoji}
            currentIcon={record.icon}
            close={() => {
              setIconAnchor(null)
            }}
            onSelectEmoji={(emoji) => {
              write({ emoji, icon: null })
            }}
            onSelectIcon={(icon) => {
              write({ icon, emoji: null })
            }}
            onRemove={() => {
              write({ emoji: null, icon: null })
            }}
          />
        </Popover>
      )}
    </div>
  )
}
