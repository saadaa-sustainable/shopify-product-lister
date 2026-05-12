'use client'

import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'

interface Props {
  role: string
  current: 'dashboard' | 'graphic' | 'admin' | 'duplicate' | 'customer-tagger'
}

export default function NavLinks({ role, current }: Props) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const links: { href: string; label: string; id: typeof current; roles: string[] }[] = [
    { href: '/dashboard',        label: 'Upload',    id: 'dashboard',        roles: ['admin', 'uploader'] },
    { href: '/duplicate',        label: 'Duplicate', id: 'duplicate',        roles: ['admin', 'uploader'] },
    { href: '/customer-tagger',  label: 'Tagger',    id: 'customer-tagger',  roles: ['admin'] },
    { href: '/graphic',          label: 'Images',    id: 'graphic',          roles: ['admin', 'graphic']  },
    { href: '/admin',            label: 'Admin',     id: 'admin',            roles: ['admin']             },
  ]

  const visible = links.filter(l => l.roles.includes(role))
  if (visible.length <= 1) return null

  // Close menu on outside click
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
    color: current === id ? 'var(--accent)' : 'var(--text3)',
    background: current === id ? 'var(--accent-soft)' : 'transparent',
  })

  return (
    <>
      {/* Desktop nav */}
      <nav className="hidden md:flex items-center gap-1">
        {visible.map(l => (
          <Link
            key={l.href}
            href={l.href}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
            style={linkStyle(l.id)}
          >
            {l.label}
          </Link>
        ))}
      </nav>

      {/* Mobile hamburger — order:-1 makes it the first child in parent flex */}
      <div ref={menuRef} className="relative md:hidden" style={{ order: -1 }}>
        <button
          onClick={() => setMobileOpen(o => !o)}
          aria-label="Navigation menu"
          className="w-8 h-8 flex flex-col items-center justify-center gap-[5px] rounded-lg transition"
          style={{ background: mobileOpen ? 'var(--accent-soft)' : 'transparent' }}
        >
          <span className="w-4 h-0.5 rounded-full block transition-all" style={{ background: mobileOpen ? 'var(--accent)' : 'var(--text2)' }} />
          <span className="w-4 h-0.5 rounded-full block transition-all" style={{ background: mobileOpen ? 'var(--accent)' : 'var(--text2)' }} />
          <span className="w-4 h-0.5 rounded-full block transition-all" style={{ background: mobileOpen ? 'var(--accent)' : 'var(--text2)' }} />
        </button>

        {mobileOpen && (
          <div
            className="absolute top-10 left-0 z-50 rounded-xl border p-1.5 min-w-[120px]"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: '0 8px 24px rgba(0,0,0,0.15)' }}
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
          </div>
        )}
      </div>
    </>
  )
}
