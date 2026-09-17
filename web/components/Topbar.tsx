'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Menu, RefreshCw } from 'lucide-react'
import ThemeToggle from '@/components/ThemeToggle'
import { initialsOf } from '@/components/Sidebar'
import { cn } from '@/lib/utils'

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
      className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--border-primary)] bg-[var(--bg-white)] text-[var(--text-secondary)] transition-all hover:bg-[var(--bg-muted)] active:scale-95 disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      <RefreshCw size={15} className={cn((pending || spinning) && 'motion-safe:animate-spin')} aria-hidden />
    </button>
  )
}

/** Top bar — hamburger + app name on mobile; refresh, theme and avatar on the right. */
export default function Topbar({ user, onMenuClick }: TopbarProps) {
  return (
    <header
      data-testid="topbar"
      className="sticky top-0 z-10 flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-[var(--border-primary)] bg-[var(--bg-white)] px-4 md:px-6"
    >
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          aria-label="Open menu"
          onClick={onMenuClick}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <Menu size={18} aria-hidden />
        </button>
        <span className="truncate font-display text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] md:hidden">
          Saadaa Lister
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <RefreshButton />
        <ThemeToggle />
        <div
          className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-[var(--brand-primary)]"
          aria-label={user.name}
          title={user.name}
        >
          <span className="text-[12px] font-semibold text-[#1A1712]">{initialsOf(user.name)}</span>
        </div>
      </div>
    </header>
  )
}
