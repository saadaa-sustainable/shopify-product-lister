'use client'

import Link from 'next/link'

interface Props {
  role: string
  current: 'dashboard' | 'graphic' | 'admin'
}

export default function NavLinks({ role, current }: Props) {
  const links: { href: string; label: string; id: typeof current; roles: string[] }[] = [
    { href: '/dashboard', label: 'Upload',    id: 'dashboard', roles: ['admin', 'uploader'] },
    { href: '/graphic',   label: 'Images',    id: 'graphic',   roles: ['admin', 'graphic']  },
    { href: '/admin',     label: 'Admin',     id: 'admin',     roles: ['admin']             },
  ]

  const visible = links.filter(l => l.roles.includes(role))
  if (visible.length <= 1) return null

  return (
    <nav className="hidden md:flex items-center gap-1 ml-4">
      {visible.map(l => (
        <Link
          key={l.href}
          href={l.href}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
          style={{
            color: current === l.id ? 'var(--accent)' : 'var(--text3)',
            background: current === l.id ? 'var(--accent-soft)' : 'transparent',
          }}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  )
}
