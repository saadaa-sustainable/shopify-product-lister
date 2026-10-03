'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { ChevronRight, Home } from 'lucide-react'
import Sidebar from '@/components/Sidebar'
import Topbar from '@/components/Topbar'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { cn } from '@/lib/utils'
import { NAV_ITEMS, type NavId } from '@/lib/nav-items'

interface Props {
  title: string
  subtitle: string
  user: { name: string; role: string }
  current: NavId
  /** Sticky shelf between the topbar and the page (the Upload stepper). */
  belowHeader?: ReactNode
  /** Right-aligned controls in the page header (e.g. Know More). */
  headerActions?: ReactNode
  /** The page draws its own hero title — keep the breadcrumb, skip the header row. */
  hideHeader?: boolean
  children: ReactNode
}

/**
 * Authenticated workspace — the DAM's shell structure: a persistent sidebar on
 * desktop (slide-in drawer on mobile), a topbar, then a scrolling content
 * column with breadcrumb, page header and the page itself.
 */
export default function AppShell({ title, subtitle, user, current, belowHeader, headerActions, hideHeader, children }: Props) {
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
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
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
        <Sidebar user={user} current={current} onClose={() => setSidebarOpen(false)} />
      </div>

      {/* Right: topbar + content */}
      <div className="flex h-dvh min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar user={user} onMenuClick={() => setSidebarOpen(true)} />

        <div className="min-h-0 flex-1 overflow-y-auto">
          {belowHeader}
          <AnimatedMain>
            <div>
              <Breadcrumb pathname={pathname} />
              {!hideHeader && <div className="mt-3 flex items-center gap-2">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-primary)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                  {Icon && <Icon size={16} aria-hidden />}
                </span>
                <div className="min-w-0">
                  <h1 className="truncate font-display text-[20px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] sm:text-[22px]">
                    {title}
                  </h1>
                  <p className="mt-0.5 text-[13px] text-[var(--text-tertiary)]">{subtitle}</p>
                </div>
                {headerActions && <div className="ml-auto shrink-0">{headerActions}</div>}
              </div>}
            </div>
            {children}
          </AnimatedMain>
        </div>
      </div>
    </div>
  )
}

/** Home icon › path segments, labelled from the nav where the path is a destination. */
function Breadcrumb({ pathname }: { pathname: string }) {
  const segments = pathname === '/home' ? [] : pathname.split('/').filter(Boolean)
  const crumbs = segments.map((seg, i) => {
    const href = '/' + segments.slice(0, i + 1).join('/')
    return { href, label: NAV_ITEMS.find(n => n.href === href)?.label ?? seg, isLast: i === segments.length - 1 }
  })
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px]">
      <Link
        href="/home"
        aria-label="Home"
        className="flex h-[22px] w-[22px] items-center justify-center text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
      >
        <Home size={13} aria-hidden />
      </Link>
      {crumbs.length > 0 && <ChevronRight size={12} className="text-[var(--border-strong)]" aria-hidden />}
      {crumbs.map(crumb => (
        <span key={crumb.href} className="flex items-center gap-1.5">
          {crumb.isLast ? (
            <span className="font-semibold text-[var(--text-primary)]">{crumb.label}</span>
          ) : (
            <>
              <Link href={crumb.href} className="text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]">
                {crumb.label}
              </Link>
              <ChevronRight size={12} className="text-[var(--border-strong)]" aria-hidden />
            </>
          )}
        </span>
      ))}
    </nav>
  )
}
