'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { LogOut, X } from 'lucide-react'
import Glyph from '@/components/kit/Glyph'
import ThemeToggle from '@/components/ThemeToggle'
import { NAV_GROUPS, navItemsForRole, type NavId, type NavItem } from '@/lib/nav-items'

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
 * Always in the DOM; the shell slides it in on mobile.
 */
export default function Sidebar({ user, current, badges, onClose }: SidebarProps) {
  const router = useRouter()
  const visible = navItemsForRole(user.role)

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
    router.refresh()
  }

  return (
    <aside data-testid="sidebar" className="k-side flex h-dvh shrink-0 flex-col">
      {/* Brand */}
      <div className="flex items-center gap-[10px] px-[18px] pb-[14px] pt-[18px]">
        <Link href="/home" onClick={onClose} aria-label="Saadaa Lister home" className="k-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
          सा
        </Link>
        <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
          <span className="truncate text-[15px] font-extrabold tracking-[-0.01em]">Saadaa Lister</span>
          <span className="text-[10px] font-extrabold tracking-[0.16em] text-[var(--k-brown)]">SHOPIFY OPS</span>
        </div>
        {onClose && (
          <button type="button" aria-label="Close menu" onClick={onClose} className="k-icon-btn md:hidden">
            <X size={16} aria-hidden />
          </button>
        )}
      </div>

      {/* Nav scroll area */}
      <nav className="flex flex-1 flex-col gap-[14px] overflow-y-auto px-[10px] pb-4 pt-[6px]" aria-label="Workspace navigation">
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

      {/* Theme toggle — kept out of the header by owner request (2026-10-05). */}
      <div className="flex justify-start px-4 pb-3"><ThemeToggle /></div>

      {/* Footer — user + sign out */}
      <div className="flex items-center gap-[10px] border-t border-[var(--k-line)] px-4 py-[14px]">
        <span className="k-avatar h-8 w-8 text-[11.5px]">{initialsOf(user.name)}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-[1px]">
          <span className="truncate text-[13.5px] font-bold">{user.name}</span>
          <span className="truncate text-[12px] capitalize text-[var(--k-mute)]">{user.role}</span>
        </div>
        <button type="button" onClick={signOut} title="Sign out" aria-label="Sign out" className="k-icon-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
          <LogOut size={17} aria-hidden />
        </button>
      </div>
    </aside>
  )
}

function SidebarItem({ item, active, badge, onClose }: { item: NavItem; active: boolean; badge?: string | number; onClose?: () => void }) {
  return (
    <Link
      href={item.href}
      onClick={onClose}
      aria-current={active ? 'page' : undefined}
      className={`k-sb-item k-hl select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]${active ? ' on' : ''}`}
    >
      <span className="k-sb-tile"><Glyph kind={item.glyph} size={18} /></span>
      <span className="truncate">{item.label}</span>
      {badge != null && badge !== '' && <span className="k-sb-badge">{badge}</span>}
    </Link>
  )
}
