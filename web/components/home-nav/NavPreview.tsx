'use client'

import { ChevronDown } from 'lucide-react'
import { shopImageUrl, BADGE_BG, BADGE_FG, type NavRow } from '@/lib/nav-entries'
import { accordionLinks, parseNavUrl } from '@/lib/nav-link'

/** The staged menu drawn the way the storefront drawer draws it, so a change can be judged
 *  before it is pushed rather than after. */
export function NavPreview({ rows, emptyCollections = [] }: { rows: NavRow[]; emptyCollections?: string[] }) {
  // Show what a shopper would see: the theme drops hidden blocks, and drops an item whose
  // collection has nothing visible online.
  const visible = rows.filter(r => {
    if (r.disabled) return false
    // The section skips items and in-parent image links alike when the collection is empty.
    if (r.kind !== 'category_item' && r.kind !== 'category_direct_link') return true
    const t = parseNavUrl(r.url)
    return !(t.kind === 'collection' && emptyCollections.includes(t.handle))
  })
  return (
    <div className="mx-auto w-full max-w-[380px] overflow-hidden rounded-2xl border shadow-sm"
      style={{ borderColor: 'var(--border-primary)', background: '#fff' }}>
      <div className="border-b px-4 py-3 text-[13px] font-bold uppercase tracking-wider" style={{ borderColor: '#eee' }}>
        Menu
      </div>
      <div className="max-h-[60vh] overflow-y-auto">
        {visible.map(r => {
          const img = shopImageUrl(r.imageRef)
          if (r.kind === 'category_parent' || r.kind === 'text_accordion' || r.kind === 'category_sub') {
            const top = r.kind !== 'category_sub'
            // A text accordion's links live in its HTML, so the preview draws them the way
            // the drawer does once it is open.
            const links = r.kind === 'text_accordion' ? accordionLinks(r.content) : []
            return (
              <div key={r.id}>
                <div className="flex items-center justify-between border-b px-4 py-3"
                  style={{ borderColor: '#f2f2f2', paddingLeft: top ? 16 : 28, background: top ? '#fff' : '#fcfcfc' }}>
                  <span className={top ? 'text-[13px] font-bold uppercase tracking-wide' : 'text-[13px] font-semibold'}
                    style={{ color: '#111' }}>{r.title || 'untitled'}</span>
                  <ChevronDown className="h-4 w-4" style={{ color: '#999' }} aria-hidden="true" />
                </div>
                {links.map((l, i) => (
                  <div key={i} className="border-b py-2 text-[12.5px]" style={{ borderColor: '#f7f7f7', paddingLeft: 28, paddingRight: 16, color: '#444' }}>
                    {l.label}
                  </div>
                ))}
              </div>
            )
          }
          if (r.kind === 'secondary_link') {
            return (
              <div key={r.id} className="flex items-center gap-2 border-b px-4 py-3" style={{ borderColor: '#f2f2f2' }}>
                <span className="text-[13px] font-bold uppercase tracking-wide" style={{ color: '#111' }}>{r.title || 'untitled'}</span>
                {r.badge && <span className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase" style={{ background: r.badgeBg || BADGE_BG, color: r.badgeFg || BADGE_FG }}>{r.badge}</span>}
              </div>
            )
          }
          return (
            <div key={r.id} className="flex items-center gap-3 border-b py-2.5" style={{ borderColor: '#f7f7f7', paddingLeft: r.depth === 2 ? 40 : 28, paddingRight: 16 }}>
              {img
                ? <img src={img} alt="" className="h-9 w-9 flex-shrink-0 rounded object-cover" />
                : <span className="h-9 w-9 flex-shrink-0 rounded" style={{ background: '#f0efec' }} aria-hidden="true" />}
              <span className="min-w-0 flex-1 truncate text-[13px]" style={{ color: '#222' }}>{r.title || 'untitled'}</span>
              {r.badge && <span className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase" style={{ background: r.badgeBg || BADGE_BG, color: r.badgeFg || BADGE_FG }}>{r.badge}</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
