'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import NavLinks from '@/components/NavLinks'
import ThemeToggle from '@/components/ThemeToggle'
import LogoutButton from '@/components/LogoutButton'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { Avatar } from '@/components/ui/Avatar'
import { cn } from '@/lib/utils'
import { navItemsForRole, NAV_GROUPS, type NavId } from '@/lib/nav-items'

interface Props {
  title: string
  subtitle: string
  user: { name: string; role: string }
  current: NavId
  belowHeader?: ReactNode
  children: ReactNode
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-inset'

export default function AppShell({ title, subtitle, user, current, belowHeader, children }: Props) {
  const items = navItemsForRole(user.role)

  return (
    <div className="app-canvas min-h-dvh md:flex">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'hidden md:flex md:flex-col md:w-60 md:shrink-0 md:h-dvh md:sticky md:top-0',
          'bg-[var(--bg-surface)]',
          'border-r border-[var(--border-primary)]',
        )}
      >
        <Link
          href="/home"
          className={cn(
            'flex items-center gap-2.5 px-5 h-[57px] shrink-0',
            'border-b border-[var(--border-primary)]',
            focusRing,
          )}
          aria-label="Home"
        >
          <span className="brand-gradient w-9 h-9 rounded-lg flex items-center justify-center font-bold text-sm text-[var(--primary-foreground)]">
            S
          </span>
          <span className="font-display font-bold text-base text-[var(--text-primary)]">
            Saadaa <span className="text-brand-gradient">Lister</span>
          </span>
        </Link>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-5" aria-label="Primary">
          {NAV_GROUPS.map(group => {
            const g = items.filter(i => i.group === group)
            if (g.length === 0) return null
            return (
              <div key={group}>
                <p className="px-3 mb-1.5 text-xs font-semibold text-[var(--text-tertiary)]">
                  {group}
                </p>
                <div className="space-y-0.5">
                  {g.map(it => {
                    const Icon = it.icon
                    const active = current === it.id
                    return (
                      <Link
                        key={it.href}
                        href={it.href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex items-center gap-3 px-3 min-h-[44px] rounded-xl text-sm font-semibold',
                          'transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98] border',
                          focusRing,
                          active
                            ? 'text-[var(--text-primary)] bg-[var(--brand-tint)] border-transparent'
                            : 'text-[var(--text-secondary)] border-transparent hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]',
                        )}
                      >
                        <Icon
                          className={cn(
                            'w-[18px] h-[18px] shrink-0',
                            active ? 'text-[var(--brand-primary)]' : 'text-[var(--text-tertiary)]',
                          )}
                          aria-hidden="true"
                        />
                        <span className="flex-1">{it.label}</span>
                      </Link>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </nav>

        {/* Identity footer */}
        <div className="px-4 py-3 flex items-center gap-2.5 border-t border-[var(--border-primary)]">
          <Avatar
            fallback={user.name.charAt(0).toUpperCase()}
            alt={user.name}
            size={34}
            className="ring-1 ring-[var(--border-primary)]"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold truncate text-[var(--text-primary)]">{user.name}</p>
            <span className="mt-0.5 block text-xs font-medium capitalize text-[var(--text-tertiary)]">
              {user.role}
            </span>
          </div>
        </div>
      </aside>

      {/* ── Right column ──────────────────────────────────────────── */}
      <div className="flex-1 min-w-0 flex flex-col min-h-dvh">
        {/* Page context and account actions */}
        <header className="glass-header flex items-center gap-3 px-4 md:px-8 h-[57px] shrink-0">
          {/* Mobile: hamburger + glass Sheet drawer (sidebar is hidden < md) */}
          <NavLinks role={user.role} userName={user.name} current={current} mobileOnly />
          <Link href="/home" className={cn('md:hidden flex items-center rounded-lg', focusRing)} aria-label="Home">
            <span className="brand-gradient w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs text-[var(--primary-foreground)]">
              S
            </span>
          </Link>

          <div className="min-w-0 flex-1">
            <h1 className="font-display font-bold text-sm md:text-base leading-tight truncate text-[var(--text-primary)]">
              {title}
            </h1>
            <p className="hidden sm:block text-xs leading-tight truncate text-[var(--text-tertiary)]">{subtitle}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />
            <LogoutButton />
          </div>
        </header>

        {belowHeader}

        <AnimatedMain>{children}</AnimatedMain>
      </div>
    </div>
  )
}
