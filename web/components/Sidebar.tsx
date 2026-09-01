'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { LogOut, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { NAV_GROUPS, navItemsForRole, type NavId, type NavItem } from '@/lib/nav-items'

interface SidebarProps {
  user: { name: string; role: string }
  current: NavId
  onClose?: () => void
}

/** Initials for the avatar disc — first letters of up to two words. */
export function initialsOf(name: string): string {
  return name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
}

/**
 * Desktop side nav — the DAM's sidebar structure with this app's destinations:
 * brand block, one uppercase-labelled group per nav group, active item as a
 * dark pill with the brand-yellow icon, user + sign out in the footer.
 * Always in the DOM; the shell slides it in on mobile.
 */
export default function Sidebar({ user, current, onClose }: SidebarProps) {
  const router = useRouter()
  const visible = navItemsForRole(user.role)

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
    router.refresh()
  }

  return (
    <aside
      data-testid="sidebar"
      className="flex h-dvh w-[232px] shrink-0 flex-col border-r border-[var(--border-primary)] bg-[var(--bg-surface)]"
    >
      {/* Brand */}
      <div className="flex items-center gap-[10px] border-b border-[var(--border-primary)] px-4 pb-[14px] pt-[18px]">
        <Link
          href="/home"
          onClick={onClose}
          aria-label="Saadaa Lister home"
          className="grid h-7 w-7 flex-none place-items-center overflow-hidden rounded-[6px] border border-[var(--border-primary)] bg-[var(--bg-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <Image src="/brand/saadaa-logo.png" alt="SAADAA" width={28} height={28} className="object-contain" />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
            Saadaa Lister
          </div>
          <div className="mt-0.5 font-mono text-[10.5px] tracking-[0.02em] text-[var(--text-tertiary)]">
            SAADAA
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            aria-label="Close menu"
            onClick={onClose}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-tertiary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] md:hidden"
          >
            <X size={15} />
          </button>
        )}
      </div>

      {/* Nav scroll area */}
      <nav className="flex-1 overflow-y-auto px-[14px] py-3" aria-label="Workspace navigation">
        {NAV_GROUPS.map(group => {
          const items = visible.filter(l => l.group === group)
          if (items.length === 0) return null
          return (
            <div key={group} className="pb-2 pt-1">
              <div className="px-[10px] py-[6px] text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
                {group}
              </div>
              <div className="flex flex-col gap-[1px]">
                {items.map(item => (
                  <SidebarItem key={item.href} item={item} active={item.id === current} onClose={onClose} />
                ))}
              </div>
            </div>
          )
        })}
      </nav>

      {/* Footer — user info + sign out */}
      <div className="flex items-center gap-[10px] border-t border-[var(--border-primary)] px-[10px] py-[10px]">
        <div className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full bg-[var(--brand-primary)]">
          <span className="text-[12px] font-semibold text-[#1A1712]">{initialsOf(user.name)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-semibold text-[var(--text-primary)]">{user.name}</div>
          <div className="truncate text-[10.5px] capitalize text-[var(--text-tertiary)]">{user.role}</div>
        </div>
        <button
          type="button"
          onClick={signOut}
          title="Sign out"
          aria-label="Sign out"
          className="rounded p-1 text-[var(--text-tertiary)] transition-colors hover:text-[var(--error-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <LogOut size={14} aria-hidden />
        </button>
      </div>
    </aside>
  )
}

function SidebarItem({ item, active, onClose }: { item: NavItem; active: boolean; onClose?: () => void }) {
  const Icon = item.icon
  return (
    <Link
      href={item.href}
      onClick={onClose}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex select-none items-center gap-[10px] rounded-[8px] px-[10px] py-[8px] text-[13px] font-medium transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
        active
          ? 'bg-[var(--text-primary)] text-[var(--bg-white)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]',
      )}
    >
      <span className={cn('flex items-center justify-center transition-colors', active ? 'text-[var(--brand-primary)]' : 'text-[var(--text-tertiary)]')}>
        <Icon size={15} className="shrink-0" aria-hidden />
      </span>
      <span className="flex-1 truncate">{item.label}</span>
    </Link>
  )
}
