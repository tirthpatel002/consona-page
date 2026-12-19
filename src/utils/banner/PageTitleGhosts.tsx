import { useEffect, useState } from 'react'
import { Popover } from '../../editor/core'
import { EmojiPicker } from '../../plugins/emoji/EmojiPicker'
import { BannerPicker } from './BannerPicker'
import { loadBannerRecord, onBannerChange, saveBannerRecord, type BannerFill } from './bannerModel'

/**
 * Cover and icon controls in the page itself, immediately above the title, ghost buttons revealed on hover.
 *
 * They write the same record the banner chrome reads, and signal the change so the cover appears without a reload.
 */
export function PageTitleGhosts({ documentId }: { readonly documentId: string }) {
  return <PageTitleGhostsInner key={documentId} documentId={documentId} />
}

function PageTitleGhostsInner({ documentId }: { readonly documentId: string }) {
  const [record, setRecord] = useState(() => loadBannerRecord(documentId))
  const [coverAnchor, setCoverAnchor] = useState<DOMRect | null>(null)
  const [iconAnchor, setIconAnchor] = useState<DOMRect | null>(null)

  useEffect(() => {
    return onBannerChange(documentId, () => {
      setRecord(loadBannerRecord(documentId))
    })
  }, [documentId])

  const write = (next: { banner?: BannerFill | null; emoji?: string | null }) => {
    saveBannerRecord(documentId, {
      ...record,
      ...(next.banner === undefined ? {} : { banner: next.banner }),
      ...(next.emoji === undefined ? {} : { emoji: next.emoji }),
    })
    setRecord(loadBannerRecord(documentId))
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
        {record.emoji ? 'Change icon' : 'Add icon'}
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
          <EmojiPicker
            close={() => {
              setIconAnchor(null)
            }}
            onSelect={(emoji) => {
              write({ emoji })
              setIconAnchor(null)
            }}
          />
        </Popover>
      )}
    </div>
  )
}
