'use client'

import Link from 'next/link'
import { useState } from 'react'
import { motion } from 'framer-motion'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Menu, X } from 'lucide-react'
import { Sheet } from '@/components/ui/Sheet'
import { springSnappy } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { navItemsForRole, NAV_GROUPS, type NavId } from '@/lib/nav-items'

interface Props {
  role: string
  userName?: string
  mobileOnly?: boolean
  current: NavId
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

export default function NavLinks({ role, userName, mobileOnly, current }: Props) {
  const [mobileOpen, setMobileOpen] = useState(false)

  // Single source of truth + role filtering live in '@/lib/nav-items'.
  const visible = navItemsForRole(role)
  if (visible.length <= 1) return null

  return (
    <>
      {/* ── Desktop pill nav — gradient spring indicator glides between links ── */}
      {!mobileOnly && (
        <nav
          aria-label="Primary"
          className={cn(
            'hidden md:flex items-center gap-1 p-1 rounded-full',
            'bg-[var(--glass-bg)] border border-[var(--glass-border)] backdrop-blur-[var(--glass-blur)]',
          )}
        >
          {visible.map(l => {
            const active = current === l.id
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative px-3.5 py-1.5 rounded-full text-xs font-semibold transition-[transform,opacity] active:scale-[0.98]',
                  focusRing,
                  active
                    ? 'text-[var(--primary-foreground)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                )}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active-pill"
                    transition={springSnappy}
                    className="absolute inset-0 rounded-full brand-gradient shadow-[var(--shadow-glow)]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-[1]">{l.label}</span>
              </Link>
            )
          })}
        </nav>
      )}

      {/* ── Mobile hamburger (44px target) ─────────────────────────── */}
      <div className="md:hidden -order-1">
        <button
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={mobileOpen}
          className={cn(
            'w-11 h-11 -ml-2 flex items-center justify-center rounded-xl transition-[transform,opacity] active:scale-95',
            'text-[var(--text-secondary)] hover:bg-[var(--accent-warm-tint)] hover:text-[var(--text-primary)]',
            focusRing,
          )}
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* ── Mobile drawer — Radix glass Sheet ──────────────────────── */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen} side="left" width={304}>
        <div className="flex h-full flex-col overflow-y-auto">
          <DialogPrimitive.Title className="sr-only">Navigation menu</DialogPrimitive.Title>

          {/* Header: brand mark + identity */}
          <div className="pt-safe px-5 pb-4 border-b border-[var(--glass-border)]">
            <div className="flex items-center justify-between">
              <Link
                href="/home"
                onClick={() => setMobileOpen(false)}
                className={cn('flex items-center gap-2.5 rounded-lg', focusRing)}
                aria-label="Home"
              >
                <span className="brand-gradient w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm text-[var(--primary-foreground)] shadow-[var(--shadow-glow)] shrink-0">
                  S
                </span>
                <span className="font-display font-bold text-base leading-none text-[var(--text-primary)]">
                  Saadaa <span className="text-brand-gradient">Lister</span>
                </span>
              </Link>
              <button
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className={cn(
                  'w-11 h-11 flex items-center justify-center rounded-xl transition-[transform,opacity] active:scale-95',
                  'text-[var(--text-tertiary)] hover:bg-[var(--accent-warm-tint)] hover:text-[var(--text-primary)]',
                  focusRing,
                )}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            {userName && (
              <div className="flex items-center gap-2 mt-3 pl-0.5">
                <span className="text-xs font-medium truncate text-[var(--text-secondary)]">{userName}</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize shrink-0 bg-[var(--accent-warm-tint)] text-[var(--reef-teal)]">
                  {role}
                </span>
              </div>
            )}
          </div>

          {/* Grouped destinations */}
          <nav className="flex-1 px-3 py-4 space-y-5" aria-label="Primary">
            {(() => {
              let idx = 0
              return NAV_GROUPS.map(group => {
                const items = visible.filter(l => l.group === group)
                if (items.length === 0) return null
                return (
                  <div key={group}>
                    <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">
                      {group}
                    </p>
                    <div className="space-y-0.5">
                      {items.map(l => {
                        const Icon = l.icon
                        const active = current === l.id
                        const delay = idx++ * 0.035
                        return (
                          <motion.div
                            key={l.href}
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: 0.08 + delay, duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                          >
                            <Link
                              href={l.href}
                              onClick={() => setMobileOpen(false)}
                              aria-current={active ? 'page' : undefined}
                              className={cn(
                                'flex items-center gap-3 px-3 min-h-[46px] rounded-xl text-sm font-semibold',
                                'transition-[transform,opacity] active:scale-[0.98] border',
                                focusRing,
                                active
                                  ? 'text-[var(--text-primary)] bg-[var(--accent-warm-tint)] border-[var(--border-warm)]'
                                  : 'text-[var(--text-secondary)] border-transparent hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]',
                              )}
                            >
                              <Icon
                                className={cn(
                                  'w-[18px] h-[18px] shrink-0',
                                  active ? 'text-[var(--reef-teal)]' : 'text-[var(--text-tertiary)]',
                                )}
                                aria-hidden="true"
                              />
                              <span className="flex-1">{l.label}</span>
                              {active && (
                                <span className="brand-gradient w-1.5 h-1.5 rounded-full shrink-0" aria-hidden="true" />
                              )}
                            </Link>
                          </motion.div>
                        )
                      })}
                    </div>
                  </div>
                )
              })
            })()}
          </nav>
        </div>
      </Sheet>
    </>
  )
}
