'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import NavLinks from '@/components/NavLinks'
import ThemeToggle from '@/components/ThemeToggle'
import LogoutButton from '@/components/LogoutButton'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { navItemsForRole, NAV_GROUPS, type NavId } from '@/lib/nav-items'

interface Props {
  title: string
  subtitle: string
  user: { name: string; role: string }
  current: NavId
  belowHeader?: ReactNode
  children: ReactNode
}

export default function AppShell({ title, subtitle, user, current, belowHeader, children }: Props) {
  const items = navItemsForRole(user.role)

  return (
    <div className="app-canvas min-h-dvh md:flex">
      {/* ── Desktop sidebar ───────────────────────────────────────── */}
      <aside
        className="hidden md:flex md:flex-col md:w-60 md:shrink-0 md:h-dvh md:sticky md:top-0"
        style={{ borderRight: '1px solid var(--border-soft)', background: 'var(--bg-white)' }}
      >
        <Link
          href="/home"
          className="flex items-center gap-2.5 px-5 h-[57px] shrink-0"
          style={{ borderBottom: '1px solid var(--border-soft)' }}
          aria-label="Home"
        >
          <div className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm" style={{ background: 'var(--accent-yellow)', color: 'var(--text-primary)' }}>S</div>
          <span className="font-bold text-base" style={{ color: 'var(--text-primary)' }}>Saadaa Lister</span>
        </Link>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-5">
          {NAV_GROUPS.map(group => {
            const g = items.filter(i => i.group === group)
            if (g.length === 0) return null
            return (
              <div key={group}>
                <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--text-tertiary)' }}>{group}</p>
                <div className="space-y-0.5">
                  {g.map(it => {
                    const Icon = it.icon
                    const active = current === it.id
                    return (
                      <Link
                        key={it.href}
                        href={it.href}
                        aria-current={active ? 'page' : undefined}
                        className="flex items-center gap-3 px-3 rounded-xl text-sm font-semibold transition-colors active:scale-[0.98]"
                        style={{
                          minHeight: 42,
                          color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                          background: active ? 'var(--accent-warm-tint)' : 'transparent',
                          border: `1px solid ${active ? 'var(--border-warm)' : 'transparent'}`,
                        }}
                      >
                        <Icon className="w-[18px] h-[18px] shrink-0" style={{ color: active ? 'var(--text-primary)' : 'var(--text-tertiary)' }} aria-hidden="true" />
                        <span className="flex-1">{it.label}</span>
                        {active && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--accent-yellow)' }} aria-hidden="true" />}
                      </Link>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </nav>

        <div className="px-4 py-3 flex items-center gap-2.5" style={{ borderTop: '1px solid var(--border-soft)' }}>
          <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0" style={{ background: 'var(--accent-warm-tint)', color: 'var(--text-primary)', border: '1px solid var(--border-warm)' }}>
            {user.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{user.name}</p>
            <p className="text-[10px] capitalize" style={{ color: 'var(--text-tertiary)' }}>{user.role}</p>
          </div>
        </div>
      </aside>

      {/* ── Right column ──────────────────────────────────────────── */}
      <div className="flex-1 min-w-0 flex flex-col min-h-dvh">
        <header
          className="sticky top-0 z-40 flex items-center gap-3 px-4 md:px-6 h-[57px] shrink-0"
          style={{ background: 'var(--glass-bg)', backdropFilter: 'blur(var(--glass-blur))', WebkitBackdropFilter: 'blur(var(--glass-blur))', borderBottom: '1px solid var(--border-soft)' }}
        >
          {/* Mobile: hamburger + drawer (sidebar is hidden < md) */}
          <NavLinks role={user.role} userName={user.name} current={current} mobileOnly />
          <Link href="/home" className="md:hidden flex items-center" aria-label="Home">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs" style={{ background: 'var(--accent-yellow)', color: 'var(--text-primary)' }}>S</div>
          </Link>

          <div className="min-w-0 flex-1">
            <h1 className="font-bold text-sm md:text-base leading-tight truncate" style={{ color: 'var(--text-primary)' }}>{title}</h1>
            <p className="hidden sm:block text-xs leading-tight truncate" style={{ color: 'var(--text-tertiary)' }}>{subtitle}</p>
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
