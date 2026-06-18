import Link from 'next/link'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import {
  Upload, Copy, Sparkles, Library, Palette, ImageIcon, Users, Settings, ArrowRight,
  type LucideIcon,
} from 'lucide-react'

type Tool = {
  href: string
  label: string
  description: string
  icon: LucideIcon
  roles: string[]
  group: 'Create' | 'Catalog' | 'Customers' | 'Settings'
}

const TOOLS: Tool[] = [
  { href: '/dashboard',                 label: 'Upload',            description: 'Bulk-upload products from an Excel sheet.',          icon: Upload,   roles: ['admin', 'uploader'],            group: 'Create' },
  { href: '/duplicate',                 label: 'Duplicate',         description: 'Clone products with new titles, tags, and prices.',  icon: Copy,     roles: ['admin', 'uploader'],            group: 'Create' },
  { href: '/duplicate?mode=color-launch', label: 'New Color Launch', description: 'Launch new colorways across a product family.',     icon: Sparkles, roles: ['admin', 'uploader'],            group: 'Create' },
  { href: '/collections',               label: 'Collections',       description: 'Create, find, and edit collection metafields.',      icon: Library,  roles: ['admin', 'uploader'],            group: 'Catalog' },
  { href: '/colors',                    label: 'Colors',            description: 'Browse the colour repository and swatches.',         icon: Palette,  roles: ['admin', 'uploader', 'graphic'], group: 'Catalog' },
  { href: '/graphic',                   label: 'Images',            description: 'Upload, reorder, and rename product images.',        icon: ImageIcon, roles: ['admin', 'graphic'],            group: 'Catalog' },
  { href: '/customer-tagger',           label: 'Tag Customers',     description: 'Tag customers by their order history.',              icon: Users,    roles: ['admin'],                        group: 'Customers' },
  { href: '/admin',                     label: 'Admin',             description: 'Manage team members and access.',                    icon: Settings, roles: ['admin'],                        group: 'Settings' },
]

const GROUPS = ['Create', 'Catalog', 'Customers', 'Settings'] as const

export default async function HomePage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  const visible = TOOLS.filter(t => t.roles.includes(user.role))

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
      <h1 className="text-2xl sm:text-3xl font-bold mb-1" style={{ color: 'var(--text-primary)' }}>
        Welcome back, {user.name.split(' ')[0]}
      </h1>
      <p className="text-sm mb-8" style={{ color: 'var(--text-tertiary)' }}>
        Pick a tool to get started.
      </p>

      <div className="space-y-8">
        {GROUPS.map(group => {
          const items = visible.filter(t => t.group === group)
          if (items.length === 0) return null
          return (
            <section key={group}>
              <h2 className="text-[11px] font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--text-tertiary)' }}>
                {group}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {items.map(({ href, label, description, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    className="group solid-card p-4 sm:p-5 flex items-start gap-3 transition-transform active:scale-[0.99] hover:-translate-y-0.5"
                  >
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                      style={{ background: 'var(--accent-warm-tint)', border: '1px solid var(--border-warm)' }}
                    >
                      <Icon className="w-5 h-5" style={{ color: 'var(--text-primary)' }} aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>{label}</h3>
                        <ArrowRight className="w-3.5 h-3.5 opacity-0 -translate-x-1 transition-all group-hover:opacity-100 group-hover:translate-x-0" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
                      </div>
                      <p className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-tertiary)' }}>{description}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
