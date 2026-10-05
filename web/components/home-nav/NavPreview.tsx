'use client'

import { useMemo, useState } from 'react'
import { shopImageUrl, BADGE_BG, BADGE_FG, type NavRow } from '@/lib/nav-entries'
import { accordionLinks, parseNavUrl } from '@/lib/nav-link'
import { buildDrawerTree, type DrawerLink as Link, type DrawerMain as MainNode } from '@/lib/nav-drawer-tree'
import './nav-preview.css'

/**
 * The staged menu inside a phone, drawn the way saadaa.in draws its hamburger drawer —
 * markup order, sizes and colours follow sections/mobile-app-nav.liquid + assets/mobile-app-nav.css
 * on the live theme (drawer--sm = 92vw, header 60px, accordions with +/−, 32px thumbnails,
 * sticky trust badge). The screen is laid out at 375px and scaled into the frame so every size
 * is the storefront's own. Keep it in step when the theme section changes.
 */

const LOGO = 'https://cdn.shopify.com/s/files/1/0450/3476/6485/files/image_1.png?v=1749793852'
const SCREEN_W = 375
const SCREEN_H = 834
const SCALE = 278 / SCREEN_W

function Badge({ row, auto }: { row: NavRow; auto?: boolean }) {
  if (!row.badge) return null
  return <span className="sd-badge" style={{ background: row.badgeBg || BADGE_BG, color: row.badgeFg || BADGE_FG, marginLeft: auto ? 'auto' : undefined }}>{row.badge}</span>
}

function Thumb({ row }: { row: NavRow }) {
  const src = shopImageUrl(row.imageRef)
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={`${src}?width=64`} alt="" className="sd-img" loading="lazy" decoding="async" /> : null
}

const Chevron = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
)

export function NavPreview({ rows, emptyCollections = [], trustText = '' }: { rows: NavRow[]; emptyCollections?: string[]; trustText?: string }) {
  // Show what a shopper would see: the theme drops hidden blocks, and skips items and in-parent
  // image links whose collection has nothing visible online.
  const tree = useMemo(() => buildDrawerTree(rows.filter(r => {
    if (r.disabled) return false
    if (r.kind !== 'category_item' && r.kind !== 'category_direct_link') return true
    const t = parseNavUrl(r.url)
    return !(t.kind === 'collection' && emptyCollections.includes(t.handle))
  })), [rows, emptyCollections])

  // Like mobile-app-nav.js: one main accordion open at a time — the first "open by default", else the first.
  const mains = tree.filter((n): n is MainNode => n.kind === 'main')
  const defaultMain = (mains.find(m => m.row.openByDefault) ?? mains[0])?.row.id ?? null
  const [mainOpen, setMainOpen] = useState<string | null | undefined>(undefined)
  const openMain = mainOpen === undefined ? defaultMain : mainOpen
  const [opened, setOpened] = useState<Set<string>>(new Set())
  const flip = (id: string) => setOpened(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const link = (l: Link) => (
    <li key={l.row.id} className="sd-li">
      <span className={l.nested ? 'sd-a sd-a--item' : 'sd-a'}>
        <Thumb row={l.row} />{l.row.title || 'untitled'}<Badge row={l.row} />
      </span>
    </li>
  )

  return (
    <figure className="ph-frame" aria-label="Phone preview of the storefront drawer menu">
      <span className="ph-btn" style={{ left: -3, top: 120, height: 34 }} />
      <span className="ph-btn" style={{ left: -3, top: 166, height: 56 }} />
      <span className="ph-btn" style={{ right: -3, top: 150, height: 78 }} />
      <div className="ph-screen">
        <span className="ph-island" aria-hidden="true" />
        <div className="sd-root" style={{ width: SCREEN_W, height: SCREEN_H, transform: `scale(${SCALE})` }}>
          <div className="sd-status" />
          <div className="sd-stage">
            <div className="sd-drawer">
              <header className="sd-head">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={LOGO} alt="Saadaa" width={114} height={21} style={{ width: 114, height: 21, marginRight: 35 }} />
                <span className="sd-login">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>
                  <span style={{ fontSize: 14 }}>Log in</span>
                </span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" /></svg>
              </header>
              <div className="sd-scroller">
                {tree.map(n => {
                  if (n.kind === 'main') {
                    const isOpen = openMain === n.row.id
                    return (
                      <div key={n.row.id} className="sd-sec">
                        <button type="button" className="sd-title" onClick={() => setMainOpen(isOpen ? null : n.row.id)} aria-expanded={isOpen}>
                          {n.row.title || 'untitled'} <span className="sd-icon">{isOpen ? '−' : '+'}</span>
                        </button>
                        {isOpen && (
                          <ul className="sd-list">
                            {n.children.map(c => c.kind === 'sub' ? (
                              <li key={c.row.id} className="sd-li">
                                <button type="button" className={opened.has(c.row.id) ? 'sd-sum open' : 'sd-sum'} onClick={() => flip(c.row.id)} aria-expanded={opened.has(c.row.id)}>
                                  <Thumb row={c.row} />{c.row.title || 'untitled'}<span style={{ marginLeft: 'auto' }}><Chevron /></span>
                                </button>
                                {opened.has(c.row.id) && <ul className="sd-sublist">{c.items.map(link)}</ul>}
                              </li>
                            ) : link(c))}
                          </ul>
                        )}
                      </div>
                    )
                  }
                  if (n.kind === 'link') return <ul key={n.row.id} className="sd-list">{link(n)}</ul>
                  const r = n.row
                  if (r.kind === 'secondary_link') {
                    return <div key={r.id} className="sd-sec"><span className="sd-title">{r.title || 'untitled'}<Badge row={r} auto /></span></div>
                  }
                  const isOpen = opened.has(r.id)
                  return (
                    <div key={r.id} className="sd-sec" style={{ lineHeight: '32px' }}>
                      <button type="button" className="sd-title" onClick={() => flip(r.id)} aria-expanded={isOpen}>
                        {r.title || 'untitled'} <span className="sd-icon">{isOpen ? '−' : '+'}</span>
                      </button>
                      {isOpen && (
                        <div className="sd-content">
                          {accordionLinks(r.content).map((l, i) => <span key={i} className="sd-textlink">{l.label}</span>)}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              {trustText && (
                <div className="sd-trust">
                  <span className="sd-stars" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map(i => <svg key={i} viewBox="0 0 24 24"><path d="M12 2.5l2.9 6 6.6.6-5 4.4 1.5 6.4L12 16.9 6 19.9l1.5-6.4-5-4.4 6.6-.6L12 2.5z" /></svg>)}
                  </span>
                  <span className="sd-trust-text">{trustText}</span>
                </div>
              )}
            </div>
          </div>
        </div>
        <span className="ph-home" aria-hidden="true" />
      </div>
    </figure>
  )
}
