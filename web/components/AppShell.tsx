'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import Sidebar, { type NavBadges } from '@/components/Sidebar'
import Topbar, { Breadcrumb } from '@/components/Topbar'
import { Backdrop } from '@/components/kit/atoms'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { cn } from '@/lib/utils'
import { NAV_ITEMS, type NavId } from '@/lib/nav-items'

interface Props {
  /** Classic header title (ignored when `hideHeader`). */
  title: string
  subtitle?: string
  user: { name: string; role: string }
  /** Highlighted nav item; omit for pages outside the nav. */
  current?: NavId
  /** Count badges on nav items, e.g. { 'product-master': 42 }. */
  navBadges?: NavBadges
  /** Sticky shelf between the topbar and the page (the Upload stepper). */
  belowHeader?: ReactNode
  /** Right-aligned controls in the page header (e.g. Know More). */
  headerActions?: ReactNode
  /**
   * Kit opt-in: skip the classic icon/title/subtitle row so the page can render
   * <PageHero> from '@/components/kit' as its first child. The breadcrumb stays
   * (it lives in the top bar). Move any `headerActions` into PageHero `actions`.
   */
  hideHeader?: boolean
  children: ReactNode
}

/**
 * Authenticated workspace: kit sidebar on desktop (slide-in drawer on mobile), the
 * breadcrumb top bar, then a scrolling content column over the kit backdrop with
 * either the classic page header or nothing (pages that render <PageHero>).
 */
export default function AppShell({ title, subtitle, user, current, navBadges, belowHeader, headerActions, hideHeader, children }: Props) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const pathname = usePathname()
  const nav = NAV_ITEMS.find(item => item.id === current)
  const Icon = nav?.icon

  // Lock body scroll on iOS while the drawer is open.
  useEffect(() => {
    if (!sidebarOpen) return
    const prev = { overflow: document.body.style.overflow, position: document.body.style.position, width: document.body.style.width }
    document.body.style.overflow = 'hidden'
    document.body.style.position = 'fixed'
    document.body.style.width = '100%'
    return () => {
      document.body.style.overflow = prev.overflow
      document.body.style.position = prev.position
      document.body.style.width = prev.width
    }
  }, [sidebarOpen])

  return (
    <div className="app-canvas flex h-dvh overflow-hidden">
      {/* Mobile overlay — closes the drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[rgba(22,21,19,.32)] md:hidden"
          onClick={() => setSidebarOpen(false)}
          style={{ touchAction: 'none' }}
          aria-hidden
        />
      )}

      {/* Sidebar — always in DOM; slides in on mobile */}
      <div
        className={cn(
          'fixed inset-y-0 left-0 z-40 transition-transform duration-200 ease-in-out md:relative md:z-auto md:flex md:flex-col',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
        )}
      >
        <Sidebar user={user} current={current} badges={navBadges} onClose={() => setSidebarOpen(false)} />
      </div>

      {/* Right: topbar + content */}
      <div className="relative isolate flex h-dvh min-w-0 flex-1 flex-col overflow-hidden">
        <Backdrop />
        <Topbar user={user} onMenuClick={() => setSidebarOpen(true)} />

        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Phone: breadcrumb is its own row and scrolls away (desktop has it in the top bar). */}
          <div className="k-top !px-[14px] md:hidden"><Breadcrumb pathname={pathname} /></div>
          {belowHeader}
          <AnimatedMain>
            {!hideHeader && (
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-primary)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                  {Icon && <Icon size={16} aria-hidden />}
                </span>
                <div className="min-w-0">
                  <h1 className="truncate font-display text-[20px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] sm:text-[22px]">
                    {title}
                  </h1>
                  {subtitle && <p className="mt-0.5 text-[13px] text-[var(--text-tertiary)]">{subtitle}</p>}
                </div>
                {headerActions && <div className="ml-auto shrink-0">{headerActions}</div>}
              </div>
            )}
            {children}
          </AnimatedMain>
        </div>
      </div>
    </div>
  )
}
