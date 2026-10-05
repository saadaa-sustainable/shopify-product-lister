'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Menu, RefreshCw } from 'lucide-react'
import { initialsOf } from '@/components/Sidebar'
import { cn } from '@/lib/utils'
import { NAV_ITEMS } from '@/lib/nav-items'

interface TopbarProps {
  user: { name: string; role: string }
  onMenuClick?: () => void
}

/**
 * Global refresh — re-runs the current route's server components (fresh data)
 * without a full reload. Spins while the refresh is in flight.
 */
function RefreshButton() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  // Keep the spin running briefly even after the transition resolves, so a fast
  // refresh still reads as a deliberate action rather than a flicker.
  const [spinning, setSpinning] = useState(false)

  const refresh = () => {
    setSpinning(true)
    startTransition(() => {
      router.refresh()
      window.setTimeout(() => setSpinning(false), 600)
    })
  }

  return (
    <button
      type="button"
      aria-label="Refresh data"
      title="Refresh"
      onClick={refresh}
      disabled={pending}
      className="k-icon-btn border border-[var(--k-line)] bg-[var(--k-paper)] transition-colors disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      <RefreshCw size={15} className={cn((pending || spinning) && 'motion-safe:animate-spin')} aria-hidden />
    </button>
  )
}

/** "Home › Section" crumbs, labelled from the nav where the path is a destination. */
export function Breadcrumb({ pathname }: { pathname: string }) {
  const segments = pathname === '/home' ? [] : pathname.split('/').filter(Boolean)
  const crumbs = segments.map((seg, i) => {
    const href = '/' + segments.slice(0, i + 1).join('/')
    return { href, label: NAV_ITEMS.find(n => n.href === href)?.label ?? seg }
  })
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap">
      {crumbs.length === 0 ? <span className="k-top-cur" aria-current="page">Home</span> : <Link href="/home">Home</Link>}
      {crumbs.map((c, i) => (
        <span key={c.href} className="flex min-w-0 items-center gap-2">
          <span aria-hidden>›</span>
          {i === crumbs.length - 1
            ? <span className="k-top-cur truncate" aria-current="page">{c.label}</span>
            : <Link href={c.href} className="truncate">{c.label}</Link>}
        </span>
      ))}
    </nav>
  )
}

/**
 * Top bar. Desktop: the spec's 56px breadcrumb bar (.k-top) with refresh on the right
 * (theme toggle lives in the sidebar footer). Phone: hamburger (44px), "सा" tile + app name, refresh, avatar —
 * the breadcrumb then renders as its own row at the top of the scroll area (AppShell).
 */
export default function Topbar({ user, onMenuClick }: TopbarProps) {
  const pathname = usePathname()
  return (
    <header data-testid="topbar" className="k-top sticky top-0 z-10 shrink-0 justify-between !px-1 md:!px-7">
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" aria-label="Open menu" onClick={onMenuClick} className="k-icon-btn !h-11 !w-11 text-[var(--k-ink)] md:hidden">
          <Menu size={20} aria-hidden />
        </button>
        <span className="flex items-center gap-2 truncate text-[15px] font-extrabold text-[var(--k-ink)] md:hidden">
          <span className="k-brand !h-[26px] !w-[26px] !rounded-[8px] !text-[11px]">सा</span>
          Saadaa Lister
        </span>
        <div className="hidden min-w-0 md:block"><Breadcrumb pathname={pathname} /></div>
      </div>

      <div className="flex shrink-0 items-center gap-2 pr-2 md:pr-0">
        <RefreshButton />
        <span className="k-avatar h-8 w-8 text-[11px] md:hidden" aria-label={user.name} title={user.name}>{initialsOf(user.name)}</span>
      </div>
    </header>
  )
}
