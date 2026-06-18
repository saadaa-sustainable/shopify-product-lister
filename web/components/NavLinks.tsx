'use client'

import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { X, Upload, Copy, Library, Palette, ImageIcon, Users, Settings, type LucideIcon } from 'lucide-react'

interface Props {
  role: string
  userName?: string
  mobileOnly?: boolean
  current: 'home' | 'dashboard' | 'graphic' | 'admin' | 'duplicate' | 'customer-tagger' | 'collections' | 'colors'
}

// Sections for the mobile drawer — turns a flat 7-item list into a scannable
// launcher. Order here is the display order.
const NAV_GROUPS = ['Create', 'Catalog', 'Customers', 'Settings'] as const

// One icon per destination — same set as the /home launcher (icon consistency).
const NAV_ICONS: Record<string, LucideIcon> = {
  dashboard: Upload,
  duplicate: Copy,
  collections: Library,
  colors: Palette,
  graphic: ImageIcon,
  'customer-tagger': Users,
  admin: Settings,
}

export default function NavLinks({ role, userName, mobileOnly, current }: Props) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setMounted(true) }, [])

  const links: { href: string; label: string; id: typeof current; roles: string[]; group: typeof NAV_GROUPS[number] }[] = [
    { href: '/dashboard',        label: 'Upload',         id: 'dashboard',        roles: ['admin', 'uploader'],            group: 'Create' },
    { href: '/duplicate',        label: 'Duplicate',      id: 'duplicate',        roles: ['admin', 'uploader'],            group: 'Create' },
    { href: '/collections',      label: 'Collections',    id: 'collections',      roles: ['admin', 'uploader'],            group: 'Catalog' },
    { href: '/colors',           label: 'Colors',         id: 'colors',           roles: ['admin', 'uploader', 'graphic'], group: 'Catalog' },
    { href: '/graphic',          label: 'Images',         id: 'graphic',          roles: ['admin', 'graphic'],             group: 'Catalog' },
    { href: '/customer-tagger',  label: 'Tag Customers',  id: 'customer-tagger',  roles: ['admin'],                        group: 'Customers' },
    { href: '/admin',            label: 'Admin',          id: 'admin',            roles: ['admin'],                        group: 'Settings' },
  ]

  const visible = links.filter(l => l.roles.includes(role))
  if (visible.length <= 1) return null

  useEffect(() => {
    if (!mobileOpen) return
    function handler(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMobileOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [mobileOpen])

  const linkStyle = (id: typeof current) => ({
    color: current === id ? 'var(--text-primary)' : 'var(--text-tertiary)',
    background: current === id ? 'var(--accent-warm-tint)' : 'transparent',
    borderColor: current === id ? 'var(--border-warm)' : 'transparent',
  })

  return (
    <>
      {/* Desktop nav — hidden when the app sidebar owns desktop navigation */}
      {!mobileOnly && (
        <nav className="hidden md:flex items-center gap-1">
          {visible.map(l => (
            <Link
              key={l.href}
              href={l.href}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border"
              style={linkStyle(l.id)}
            >
              {l.label}
            </Link>
          ))}
        </nav>
      )}

      {/* Mobile hamburger */}
      <div className="md:hidden" style={{ order: -1 }}>
        <motion.button
          onClick={() => setMobileOpen(o => !o)}
          aria-label="Navigation menu"
          whileTap={{ scale: 0.95 }}
          className="w-8 h-8 flex flex-col items-center justify-center gap-[5px] rounded-lg transition"
          style={{ background: mobileOpen ? 'var(--accent-warm-tint)' : 'transparent' }}
        >
          <motion.span
            animate={{ rotate: mobileOpen ? 45 : 0, y: mobileOpen ? 6 : 0 }}
            className="w-4 h-0.5 rounded-full block"
            style={{ background: mobileOpen ? 'var(--accent-sand)' : 'var(--text-secondary)' }}
          />
          <motion.span
            animate={{ opacity: mobileOpen ? 0 : 1 }}
            className="w-4 h-0.5 rounded-full block"
            style={{ background: mobileOpen ? 'var(--accent-sand)' : 'var(--text-secondary)' }}
          />
          <motion.span
            animate={{ rotate: mobileOpen ? -45 : 0, y: mobileOpen ? -6 : 0 }}
            className="w-4 h-0.5 rounded-full block"
            style={{ background: mobileOpen ? 'var(--accent-sand)' : 'var(--text-secondary)' }}
          />
        </motion.button>
      </div>

      {/* Mobile slide-in sidebar - portal to body */}
      {mounted && createPortal(
        <AnimatePresence>
          {mobileOpen && (
            <>
              {/* Backdrop */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 md:hidden"
                style={{ background: 'rgba(0,0,0,0.5)', zIndex: 9998 }}
                onClick={() => setMobileOpen(false)}
              />
              {/* Sidebar */}
              <motion.nav
                ref={menuRef}
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="fixed top-0 left-0 h-full w-[19rem] max-w-[85vw] flex flex-col md:hidden overflow-y-auto"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  borderRight: '1px solid var(--border-soft)',
                  boxShadow: '0 0 60px rgba(0,0,0,0.28)',
                  zIndex: 9999,
                }}
              >
                {/* Header: brand mark + identity */}
                <div className="pt-safe px-5 pb-4" style={{ borderBottom: '1px solid var(--border-soft)' }}>
                  <div className="flex items-center justify-between">
                    <Link href="/home" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5" aria-label="Home">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm flex-shrink-0"
                        style={{ background: 'var(--accent-yellow)', color: 'var(--text-primary)' }}
                      >
                        S
                      </div>
                      <span className="font-bold text-base leading-none" style={{ color: 'var(--text-primary)' }}>
                        Saadaa Lister
                      </span>
                    </Link>
                    <button
                      onClick={() => setMobileOpen(false)}
                      aria-label="Close menu"
                      className="w-9 h-9 flex items-center justify-center rounded-lg transition-colors active:scale-95"
                      style={{ color: 'var(--text-tertiary)', background: 'var(--bg-muted)' }}
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  {userName && (
                    <div className="flex items-center gap-2 mt-3 pl-0.5">
                      <span className="text-xs font-medium truncate" style={{ color: 'var(--text-secondary)' }}>{userName}</span>
                      <span
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize flex-shrink-0"
                        style={{ background: 'var(--accent-warm-tint)', color: 'var(--text-secondary)', border: '1px solid var(--border-warm)' }}
                      >
                        {role}
                      </span>
                    </div>
                  )}
                </div>

                {/* Grouped destinations */}
                <div className="flex-1 px-3 py-4 space-y-5">
                  {(() => { let idx = 0; return NAV_GROUPS.map(group => {
                    const items = visible.filter(l => l.group === group)
                    if (items.length === 0) return null
                    return (
                      <div key={group}>
                        <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--text-tertiary)' }}>
                          {group}
                        </p>
                        <div className="space-y-0.5">
                          {items.map(l => {
                            const Icon = NAV_ICONS[l.id]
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
                                  className="flex items-center gap-3 px-3 rounded-xl text-sm font-semibold transition-colors active:scale-[0.98]"
                                  style={{
                                    minHeight: 46,
                                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                                    background: active ? 'var(--accent-warm-tint)' : 'transparent',
                                    border: `1px solid ${active ? 'var(--border-warm)' : 'transparent'}`,
                                  }}
                                >
                                  {Icon && (
                                    <Icon
                                      className="w-[18px] h-[18px] flex-shrink-0"
                                      style={{ color: active ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span className="flex-1">{l.label}</span>
                                  {active && (
                                    <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: 'var(--accent-yellow)' }} aria-hidden="true" />
                                  )}
                                </Link>
                              </motion.div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  }) })()}
                </div>
              </motion.nav>
            </>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  )
}
