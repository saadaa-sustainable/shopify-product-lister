'use client'

import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'

interface Props {
  role: string
  current: 'dashboard' | 'graphic' | 'admin' | 'duplicate' | 'customer-tagger' | 'collections' | 'colors'
}

export default function NavLinks({ role, current }: Props) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setMounted(true) }, [])

  const links: { href: string; label: string; id: typeof current; roles: string[] }[] = [
    { href: '/dashboard',        label: 'Upload',            id: 'dashboard',        roles: ['admin', 'uploader'] },
    { href: '/duplicate',        label: 'Product Duplicator', id: 'duplicate',        roles: ['admin', 'uploader'] },
    { href: '/collections',      label: 'Collections',        id: 'collections',      roles: ['admin', 'uploader'] },
    { href: '/colors',           label: 'Colors',             id: 'colors',           roles: ['admin', 'uploader', 'graphic'] },
    { href: '/customer-tagger',  label: 'Customer Tagger',   id: 'customer-tagger',  roles: ['admin'] },
    { href: '/graphic',          label: 'Images',            id: 'graphic',          roles: ['admin', 'graphic']  },
    { href: '/admin',            label: 'Admin',             id: 'admin',            roles: ['admin']             },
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
      {/* Desktop nav */}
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
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="fixed top-0 left-0 h-full w-64 p-5 md:hidden shadow-2xl"
                style={{ backgroundColor: 'var(--bg-base)', borderRight: '1px solid var(--border-soft)', zIndex: 9999 }}
              >
                <div className="flex items-center justify-between mb-6">
                  <span className="font-bold text-lg" style={{ color: 'var(--text-primary)' }}>Menu</span>
                  <button
                    onClick={() => setMobileOpen(false)}
                    aria-label="Close menu"
                    className="w-8 h-8 flex items-center justify-center rounded-lg"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-1">
                  {visible.map(l => (
                    <Link
                      key={l.href}
                      href={l.href}
                      onClick={() => setMobileOpen(false)}
                      className="block px-4 py-3 rounded-xl text-sm font-semibold transition-all"
                      style={linkStyle(l.id)}
                    >
                      {l.label}
                    </Link>
                  ))}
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
