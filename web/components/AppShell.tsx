'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import NavLinks from '@/components/NavLinks'
import ThemeToggle from '@/components/ThemeToggle'
import LogoutButton from '@/components/LogoutButton'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { Avatar } from '@/components/ui/Avatar'
import { cn } from '@/lib/utils'
import type { NavId } from '@/lib/nav-items'

interface Props {
  title: string
  subtitle: string
  user: { name: string; role: string }
  current: NavId
  belowHeader?: ReactNode
  children: ReactNode
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2'

export default function AppShell({ title, subtitle, user, current, belowHeader, children }: Props) {
  return (
    <div className="app-canvas min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-[var(--border-primary)] bg-[var(--bg-white)]">
        <div className="mx-auto flex h-16 max-w-[1480px] items-center gap-3 px-4 sm:px-6 lg:h-[70px] lg:px-8">
          <NavLinks role={user.role} userName={user.name} current={current} mobileOnly />

          <Link href="/home" className={cn('flex shrink-0 items-center gap-2.5 rounded-lg', focusRing)} aria-label="Saadaa Lister home">
            <span className="brand-gradient flex h-9 w-9 items-center justify-center rounded-lg text-sm font-extrabold text-[var(--primary-foreground)] shadow-[var(--shadow-xs)]">
              S
            </span>
            <span className="hidden font-display text-base font-bold text-[var(--text-primary)] sm:block">
              Saadaa Lister
            </span>
          </Link>

          <div className="hidden min-w-0 flex-1 justify-center lg:flex" role="group" aria-label="Workspace navigation">
            <NavLinks role={user.role} userName={user.name} current={current} />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <div className="hidden items-center gap-2.5 pr-1 xl:flex">
              <Avatar
                fallback={user.name.charAt(0).toUpperCase()}
                alt={user.name}
                size={34}
                className="ring-1 ring-[var(--border-primary)]"
              />
              <div className="max-w-36 leading-tight">
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">{user.name}</p>
                <p className="mt-0.5 text-xs capitalize text-[var(--text-tertiary)]">{user.role}</p>
              </div>
            </div>
            <ThemeToggle />
            <LogoutButton />
          </div>
        </div>

        <div className="border-t border-[var(--border-soft)] bg-[var(--bg-page-alt)]">
          <div className="mx-auto flex min-h-[52px] max-w-[1480px] items-center px-4 py-2 sm:px-6 lg:min-h-[54px] lg:px-8">
            <div className="min-w-0">
              <h1 className="truncate font-display text-sm font-bold text-[var(--text-primary)] sm:text-base">{title}</h1>
              <p className="mt-0.5 truncate text-xs text-[var(--text-tertiary)]">{subtitle}</p>
            </div>
          </div>
        </div>
      </header>

      {belowHeader}
      <AnimatedMain>{children}</AnimatedMain>
    </div>
  )
}
