'use client'

import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { useBrand } from '@/context/brand'
import { IconX } from '@/components/ui/icons'

interface Props {
  role: string
  current: 'dashboard' | 'graphic' | 'admin' | 'duplicate' | 'customer-tagger'
}

export default function NavLinks({ role, current }: Props) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const brand = useBrand()

  useEffect(() => { setMounted(true) }, [])

  const links = [
    { href: '/dashboard',       label: 'Upload',             id: 'dashboard'       as const, roles: ['admin', 'uploader'], feat: brand.features.upload },
    { href: '/duplicate',       label: 'Product Duplicator', id: 'duplicate'       as const, roles: ['admin', 'uploader'], feat: brand.features.duplicate },
    { href: '/customer-tagger', label: 'Customer Tagger',    id: 'customer-tagger' as const, roles: ['admin'],             feat: brand.features.customerTagger },
    { href: '/graphic',         label: 'Images',             id: 'graphic'         as const, roles: ['admin', 'graphic'],  feat: brand.features.graphic },
    { href: '/admin',           label: 'Admin',              id: 'admin'           as const, roles: ['admin'],             feat: brand.features.admin },
  ]

  const visible = links.filter(l => l.feat && l.roles.includes(role))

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

  if (visible.length <= 1) return null

  return (
    <>
      {/* Desktop nav — shared-layout active pill */}
      <nav className="hidden md:flex items-center gap-0.5">
        {visible.map(l => {
          const active = current === l.id
          return (
            <Link
              key={l.href}
              href={l.href}
              className="relative px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
              style={{ color: active ? 'var(--accent-text)' : 'var(--text-tertiary)' }}
            >
              {active && (
                <motion.span
                  layoutId="nav-active"
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                  className="absolute inset-0 rounded-lg"
                  style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-ring)' }}
                />
              )}
              <span className="relative z-10">{l.label}</span>
            </Link>
          )
        })}
      </nav>

      {/* Mobile hamburger */}
      <div className="md:hidden" style={{ order: -1 }}>
        <motion.button
          onClick={() => setMobileOpen(o => !o)}
          aria-label="Navigation menu"
          aria-expanded={mobileOpen}
          whileTap={{ scale: 0.94 }}
          className="w-9 h-9 flex flex-col items-center justify-center gap-[5px] rounded-lg transition"
          style={{ background: mobileOpen ? 'var(--accent-soft)' : 'transparent' }}
        >
          <motion.span
            animate={{ rotate: mobileOpen ? 45 : 0, y: mobileOpen ? 6 : 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
            className="w-4 h-0.5 rounded-full block"
            style={{ background: mobileOpen ? 'var(--accent-text)' : 'var(--text-secondary)' }}
          />
          <motion.span
            animate={{ opacity: mobileOpen ? 0 : 1 }}
            className="w-4 h-0.5 rounded-full block"
            style={{ background: mobileOpen ? 'var(--accent-text)' : 'var(--text-secondary)' }}
          />
          <motion.span
            animate={{ rotate: mobileOpen ? -45 : 0, y: mobileOpen ? -6 : 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
            className="w-4 h-0.5 rounded-full block"
            style={{ background: mobileOpen ? 'var(--accent-text)' : 'var(--text-secondary)' }}
          />
        </motion.button>
      </div>

      {/* Mobile slide-in drawer — portal to body */}
      {mounted && createPortal(
        <AnimatePresence>
          {mobileOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 md:hidden"
                style={{
                  background: 'rgba(6, 8, 12, 0.55)',
                  backdropFilter: 'blur(4px)',
                  WebkitBackdropFilter: 'blur(4px)',
                  zIndex: 'calc(var(--z-modal) - 1)' as unknown as number,
                }}
                onClick={() => setMobileOpen(false)}
              />
              <motion.nav
                ref={menuRef as React.RefObject<HTMLElement | null>}
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', damping: 30, stiffness: 320 }}
                className="fixed top-0 left-0 h-full w-64 p-5 md:hidden panel"
                style={{
                  background: 'var(--bg-surface)',
                  borderRadius: 0,
                  borderRight: '1px solid var(--border-primary)',
                  zIndex: 'var(--z-modal)' as unknown as number,
                }}
              >
                <div className="flex items-center justify-between mb-6">
                  <span className="microlabel">Navigation</span>
                  <button
                    onClick={() => setMobileOpen(false)}
                    aria-label="Close menu"
                    className="w-8 h-8 flex items-center justify-center rounded-lg btn-ghost !p-0 !min-h-0"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    <IconX size={16} />
                  </button>
                </div>
                <motion.div
                  className="space-y-1"
                  initial="hidden"
                  animate="visible"
                  variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.05, delayChildren: 0.08 } } }}
                >
                  {visible.map(l => {
                    const active = current === l.id
                    return (
                      <motion.div
                        key={l.href}
                        variants={{
                          hidden: { opacity: 0, x: -12 },
                          visible: { opacity: 1, x: 0, transition: { type: 'spring', stiffness: 500, damping: 34 } },
                        }}
                      >
                        <Link
                          href={l.href}
                          onClick={() => setMobileOpen(false)}
                          className="block px-4 py-3 rounded-xl text-sm font-semibold transition-all"
                          style={{
                            color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                            background: active ? 'var(--accent-soft)' : 'transparent',
                            border: `1px solid ${active ? 'var(--accent-ring)' : 'transparent'}`,
                          }}
                        >
                          {l.label}
                        </Link>
                      </motion.div>
                    )
                  })}
                </motion.div>
              </motion.nav>
            </>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  )
}
