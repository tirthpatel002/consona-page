// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  EMPTY_BANNER,
  isSafeBannerIconUrl,
  loadBannerRecord,
  saveBannerRecord,
  setBannerStore,
  type BannerRecord,
  type PageBannerStore,
} from './bannerModel'
import { PageBanner } from './PageBanner'
import { PageTitleGhosts } from './PageTitleGhosts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
if (typeof Element !== 'undefined' && !Element.prototype.scrollTo) {
  Element.prototype.scrollTo = () => undefined
}

afterEach(() => {
  setBannerStore(null)
  localStorage.clear()
  document.body.innerHTML = ''
})

describe('PageBannerStore persistence hook and IconPicker', () => {
  it('uses optional PageBannerStore hook and falls back to localStorage when unset', () => {
    const records = new Map<string, BannerRecord>()
    const customStore: PageBannerStore = {
      load: (id) => records.get(id) ?? EMPTY_BANNER,
      save: (id, rec) => {
        records.set(id, rec)
      },
    }
    const restore = setBannerStore(customStore)
    saveBannerRecord('doc-1', { ...EMPTY_BANNER, icon: 'icon:rocket' })
    expect(records.get('doc-1')?.icon).toBe('icon:rocket')
    expect(localStorage.getItem('page:banner:doc-1')).toBeNull()
    expect(loadBannerRecord('doc-1').icon).toBe('icon:rocket')

    restore()
    saveBannerRecord('doc-2', { ...EMPTY_BANNER, emoji: '🚀' })
    expect(localStorage.getItem('page:banner:doc-2')).toContain('🚀')
  })

  it('sanitizes custom icon URLs strictly', () => {
    expect(isSafeBannerIconUrl('https://example.com/icon.png')).toBe(true)
    expect(isSafeBannerIconUrl('icon:rocket')).toBe(true)
    expect(isSafeBannerIconUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeBannerIconUrl('data:image/svg+xml,<svg/>')).toBe(false)
    expect(isSafeBannerIconUrl('data:text/html,<b>hi</b>')).toBe(false)
  })

  it('lets users choose, change, and remove record.icon via PageTitleGhosts and reflects in PageBanner', () => {
    const records = new Map<string, BannerRecord>()
    const saveSpy = vi.fn((id: string, rec: BannerRecord) => {
      records.set(id, rec)
    })
    const store: PageBannerStore = {
      load: (id) => records.get(id) ?? EMPTY_BANNER,
      save: saveSpy,
    }

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() =>
      root.render(
        <>
          <PageBanner documentId="p-icon" title="Icon Test" store={store} />
          <PageTitleGhosts documentId="p-icon" store={store} />
        </>,
      ),
    )

    const addIconBtn = [...host.querySelectorAll('.page-title-ghosts__btn')].find((b) => b.textContent === 'Add icon')
    expect(addIconBtn).toBeDefined()

    // Open IconPicker -> switch to Icons tab -> choose Rocket
    act(() => {
      ;(addIconBtn as HTMLButtonElement).click()
    })
    const iconsTab = [...document.querySelectorAll('.app-icon-picker__tabs button')].find(
      (b) => b.textContent === 'Icons',
    ) as HTMLButtonElement
    act(() => iconsTab.click())

    const rocketBtn = document.querySelector<HTMLButtonElement>('button[aria-label="Rocket"]')
    expect(rocketBtn).not.toBeNull()
    act(() => {
      rocketBtn?.click()
    })

    expect(records.get('p-icon')?.icon).toBe('icon:rocket')
    expect(host.querySelector('.app-banner__icon--glyph')).not.toBeNull()
    expect([...host.querySelectorAll('.page-title-ghosts__btn')].some((b) => b.textContent === 'Change icon')).toBe(
      true,
    )

    // Reopen picker and remove icon
    const changeIconBtn = [...host.querySelectorAll('.page-title-ghosts__btn')].find(
      (b) => b.textContent === 'Change icon',
    ) as HTMLButtonElement
    act(() => changeIconBtn.click())
    const removeBtn = document.querySelector<HTMLButtonElement>('.app-icon-picker__remove')
    expect(removeBtn).not.toBeNull()
    act(() => {
      removeBtn?.click()
    })
    expect(records.get('p-icon')?.icon).toBeNull()
    expect(records.get('p-icon')?.emoji).toBeNull()
    expect(host.querySelector('.app-banner__icon--glyph')).toBeNull()

    act(() => root.unmount())
  })
})
