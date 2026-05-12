'use client'

import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

interface Props {
  role: string
  current: 'dashboard' | 'graphic' | 'admin' | 'duplicate' | 'customer-tagger'
}

export default function NavLinks({ role, current }: Props) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const links: { href: string; label: string; id: typeof current; roles: string[] }[] = [
    { href: '/dashboard',        label: 'Upload',            id: 'dashboard',        roles: ['admin', 'uploader'] },
    { href: '/duplicate',        label: 'Product Duplicator', id: 'duplicate',        roles: ['admin', 'uploader'] },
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
      <div ref={menuRef} className="relative md:hidden" style={{ order: -1 }}>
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

        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className="absolute top-10 left-0 z-50 glass-card p-1.5 min-w-[120px]"
            >
              {visible.map(l => (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setMobileOpen(false)}
                  className="block px-3 py-2 rounded-lg text-xs font-semibold transition-all"
                  style={linkStyle(l.id)}
                >
                  {l.label}
                </Link>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  )
}
