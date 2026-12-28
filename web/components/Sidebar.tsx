'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { LogOut, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import Glyph from '@/components/kit/Glyph'
import ThemeToggle from '@/components/ThemeToggle'
import { NAV_GROUPS, navItemsForRole, type NavId, type NavItem } from '@/lib/nav-items'
import { readRailPinned, saveRailPinned } from '@/lib/rail'
import { ROLE_LABEL } from '@/lib/member-view'
import type { UserRole } from '@/lib/auth'

/** Small counts pinned to nav items (e.g. Master Hub "42" errors). */
export type NavBadges = Partial<Record<NavId, string | number>>

interface SidebarProps {
  user: { name: string; role: string }
  /** Highlighted item; omit on pages that are not in the nav (e.g. /kit-preview). */
  current?: NavId
  badges?: NavBadges
  onClose?: () => void
}

/** Initials for the avatar disc — first letters of up to two words. */
export function initialsOf(name: string): string {
  return name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
}

/**
 * Side nav per design-spec/Sidebar.dc.html: "सा" brand tile + SHOPIFY OPS, brown
 * caps group labels, items with duotone glyph tiles (glyph moves on hover), active
 * item = dark pill with a yellow glyph tile, optional count badge, user footer.
 *
 * Desktop = DAM's icon rail (owner 2026-10-06, "same collapsible like DAM"): 72px of
 * glyph tiles; it opens over the page on hover or keyboard focus (content does not
 * move) and "Keep open" pins it at full width (content narrows). Pin choice: lib/rail.ts.
 * Phone = the slide-in drawer, always full width.
 */
export default function Sidebar({ user, current, badges, onClose }: SidebarProps) {
  const router = useRouter()
  const visible = navItemsForRole(user.role)

  const [pinned, setPinned] = useState(false)
  const [hover, setHover] = useState(false)
  const [keyFocus, setKeyFocus] = useState(false)
  const enterT = useRef<number | undefined>(undefined)
  const leaveT = useRef<number | undefined>(undefined)
  useEffect(() => {
    setPinned(readRailPinned(window.localStorage))
    return () => { window.clearTimeout(enterT.current); window.clearTimeout(leaveT.current) }
  }, [])
  function togglePin() {
    const next = !pinned
    setPinned(next)
    saveRailPinned(next, window.localStorage, document.documentElement)
    if (!next) { setHover(false); setKeyFocus(false) }
  }
  const expanded = pinned || hover || keyFocus

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
    router.refresh()
  }

  return (
    <div className="k-rail-slot">
      <aside
        data-testid="sidebar"
        className="k-side k-rail flex h-dvh shrink-0 flex-col"
        data-expanded={expanded || undefined}
        onMouseEnter={() => { window.clearTimeout(leaveT.current); enterT.current = window.setTimeout(() => setHover(true), 70) }}
        onMouseLeave={() => { window.clearTimeout(enterT.current); leaveT.current = window.setTimeout(() => setHover(false), 240) }}
        onFocus={e => { if ((e.target as HTMLElement).matches?.(':focus-visible')) setKeyFocus(true) }}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setKeyFocus(false) }}
        onKeyDown={e => {
          if (e.key !== 'Escape' || pinned) return
          setHover(false); setKeyFocus(false)
          ;(document.activeElement as HTMLElement | null)?.blur()
        }}
      >
        {/* Brand */}
        <div className="flex items-center gap-[10px] px-[18px] pb-[14px] pt-[18px]">
          <Link href="/home" onClick={onClose} aria-label="Saadaa Lister home" className="k-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
            सा
          </Link>
          <div className="k-rail-fade flex min-w-0 flex-1 flex-col gap-[2px]">
            <span className="truncate text-[15px] font-semibold tracking-[-0.01em]">Saadaa Lister</span>
            <span className="text-[10px] font-semibold tracking-[0.16em] text-[var(--k-brown)]">SHOPIFY OPS</span>
          </div>
          {onClose && (
            <button type="button" aria-label="Close menu" onClick={onClose} className="k-icon-btn md:hidden">
              <X size={16} aria-hidden />
            </button>
          )}
        </div>

        {/* Pin — keeps the rail open (desktop only). Icon + label swap on <html data-rail>, so a pinned load paints right. */}
        <div className="k-rail-pinrow">
          <button
            type="button"
            onClick={togglePin}
            aria-expanded={expanded}
            aria-pressed={pinned}
            aria-label={pinned ? 'Collapse the menu' : 'Keep the menu open'}
            title={pinned ? 'Collapse the menu' : 'Keep the menu open'}
            className="k-sb-item w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <span className="k-sb-tile">
              <PanelLeftOpen size={17} aria-hidden className="k-rail-when-free" />
              <PanelLeftClose size={17} aria-hidden className="k-rail-when-pinned" />
            </span>
            <span className="k-rail-fade k-rail-label">
              <span className="k-rail-when-free">Keep open</span>
              <span className="k-rail-when-pinned">Collapse</span>
            </span>
          </button>
        </div>

        {/* Nav scroll area — min-h-0 so it scrolls inside the rail and ends above the footer. */}
        <nav className="k-rail-nav flex min-h-0 flex-1 flex-col gap-[14px] overflow-y-auto overflow-x-hidden pb-4 pt-[6px]" aria-label="Workspace navigation">
          {NAV_GROUPS.map(group => {
            const items = visible.filter(l => l.group === group)
            if (items.length === 0) return null
            return (
              <div key={group} className="flex flex-col gap-[2px]">
                <span className="k-sb-group">{group}</span>
                {items.map(item => (
                  <SidebarItem key={item.href} item={item} active={item.id === current} badge={badges?.[item.id]} onClose={onClose} />
                ))}
              </div>
            )
          })}
        </nav>

        {/* Footer — its own block under the nav: theme switch (kept out of the header by owner request 2026-10-05) + user. */}
        <div className="k-rail-foot shrink-0 border-t border-[var(--k-line)]">
          <div className="k-rail-nav pt-2"><ThemeToggle /></div>
          <div className="flex items-center gap-[10px] py-[12px] pl-5 pr-4">
            <span className="k-avatar h-8 w-8 text-[12px]" aria-hidden>{initialsOf(user.name)}</span>
            <div className="k-rail-fade flex min-w-0 flex-1 flex-col gap-[1px]">
              <span className="truncate text-[14px] font-semibold">{user.name}</span>
              <span className="truncate text-[12px] capitalize text-[var(--k-mute)]">{ROLE_LABEL[user.role as UserRole] ?? user.role}</span>
            </div>
            <button type="button" onClick={signOut} title="Sign out" aria-label="Sign out" className="k-rail-fade k-icon-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
              <LogOut size={17} aria-hidden />
            </button>
          </div>
        </div>
      </aside>
    </div>
  )
}

function SidebarItem({ item, active, badge, onClose }: { item: NavItem; active: boolean; badge?: string | number; onClose?: () => void }) {
  return (
    <Link
      href={item.href}
      onClick={onClose}
      title={item.label}
      aria-current={active ? 'page' : undefined}
      className={`k-sb-item k-hl select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]${active ? ' on' : ''}`}
    >
      <span className="k-sb-tile"><Glyph kind={item.glyph} size={18} /></span>
      <span className="k-rail-fade k-rail-label">{item.label}</span>
      {badge != null && badge !== '' && <span className="k-sb-badge">{badge}</span>}
    </Link>
  )
}
