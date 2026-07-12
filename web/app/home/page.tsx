import Link from 'next/link'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import {
  Upload, Copy, Sparkles, Library, Palette, ImageIcon, Users, Settings, ArrowUpRight,
  type LucideIcon,
} from 'lucide-react'

type Size = 'hero' | 'wide' | 'tall' | 'normal'
type Tile = {
  href: string
  label: string
  description: string
  icon: LucideIcon
  roles: string[]
  size: Size
  signature?: 'swatches' | 'flow' | 'grid'
}

// Bento tiles — same destinations and sizing, quieter visual treatment.
const TILES: Tile[] = [
  { href: '/dashboard',                   label: 'Upload',           description: 'Validate an Excel catalog and create Shopify drafts.', icon: Upload,   roles: ['admin', 'uploader'],            size: 'hero',   signature: 'flow' },
  { href: '/colors',                      label: 'Colors',           description: 'Browse swatches and compare stored colors with product images.', icon: Palette,  roles: ['admin', 'uploader', 'graphic'], size: 'tall',   signature: 'swatches' },
  { href: '/duplicate',                   label: 'Duplicate',        description: 'Clone products with updated titles, tags, and prices.', icon: Copy,     roles: ['admin', 'uploader'],            size: 'normal' },
  { href: '/collections',                 label: 'Collections',      description: 'Create collections and manage their metafields.', icon: Library,  roles: ['admin', 'uploader'],            size: 'normal', signature: 'grid' },
  { href: '/duplicate?mode=color-launch', label: 'New Color Launch', description: 'Create colorways across a selected product family.', icon: Sparkles, roles: ['admin', 'uploader'],            size: 'wide',   signature: 'swatches' },
  { href: '/graphic',                     label: 'Images',           description: 'Upload, reorder, and rename product images.', icon: ImageIcon, roles: ['admin', 'graphic'],            size: 'normal' },
  { href: '/customer-tagger',             label: 'Tag Customers',    description: 'Preview and apply tags from order history.', icon: Users,    roles: ['admin'],                        size: 'normal' },
  { href: '/admin',                       label: 'Admin',            description: 'Manage team members and access.', icon: Settings, roles: ['admin'],                        size: 'normal' },
]

const SWATCHES = [
  '#546154',
  '#A2A59D',
  '#C7AC96',
  '#DCE1D8',
  '#F4F1EB',
  '#323431',
]

const SPAN: Record<Size, string> = {
  hero:   'lg:col-span-2 lg:row-span-2',
  wide:   'lg:col-span-2',
  tall:   'lg:row-span-2',
  normal: '',
}

export default async function HomePage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  const tiles = TILES.filter(t => t.roles.includes(user.role))

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6 sm:mb-8 animate-slide-up">
        <h1 className="text-2xl sm:text-3xl font-bold font-display" style={{ color: 'var(--text-primary)' }}>
          Welcome back, {user.name.split(' ')[0]}
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-tertiary)' }}>Pick a tool to get started.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 lg:auto-rows-[172px] gap-3 sm:gap-4">
        {tiles.map(({ href, label, description, icon: Icon, size, signature }, idx) => {
          const hero = size === 'hero'
          return (
            <Link
              key={href}
              href={href}
              className={`group relative solid-card glass-card-hover isolate overflow-hidden flex flex-col p-5 sm:p-6 animate-slide-up ${SPAN[size]} ${size === 'normal' || size === 'wide' ? 'min-h-[172px]' : ''}`}
              style={{ animationDelay: `${Math.min(idx * 60, 480)}ms` }}
            >
              <span
                className="pointer-events-none absolute inset-x-0 top-0 h-px"
                style={{ background: hero ? 'var(--brand-primary)' : 'var(--border-primary)' }}
                aria-hidden="true"
              />

              <div className="flex items-start justify-between relative">
                <div
                  className={`rounded-xl flex items-center justify-center flex-shrink-0 transition-transform duration-200 group-hover:scale-[1.03] ${hero ? 'w-[52px] h-[52px]' : 'w-10 h-10'}`}
                  style={{
                    background: 'var(--brand-tint)',
                    border: '1px solid var(--border-primary)',
                  }}
                >
                  <Icon className={hero ? 'w-6 h-6' : 'w-5 h-5'} style={{ color: 'var(--brand-primary)' }} aria-hidden="true" />
                </div>
                <ArrowUpRight
                  className="w-5 h-5 opacity-0 -translate-y-1 translate-x-1 transition-[transform,opacity] duration-200 group-hover:opacity-100 group-hover:translate-y-0 group-hover:translate-x-0"
                  style={{ color: 'var(--text-tertiary)' }}
                  aria-hidden="true"
                />
              </div>

              <div className="mt-auto pt-4 relative">
                <h3 className={`font-bold font-display ${hero ? 'text-xl' : 'text-base'}`} style={{ color: 'var(--text-primary)' }}>{label}</h3>
                <p className={`mt-1.5 leading-snug ${hero ? 'text-sm max-w-[34ch]' : 'text-xs'}`} style={{ color: 'var(--text-tertiary)' }}>{description}</p>

                {signature === 'swatches' && (
                  <div className="flex gap-1.5 mt-3">
                    {SWATCHES.slice(0, hero ? 6 : 5).map((c, i) => (
                      <span
                        key={i}
                        className="w-4 h-4 rounded-full border transition-transform duration-200 group-hover:scale-105"
                        style={{ background: c, transitionDelay: `${i * 25}ms` }}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                )}
                {signature === 'grid' && (
                  <div className="grid grid-cols-3 gap-1 mt-3 w-12">
                    {Array.from({ length: 9 }).map((_, i) => (
                      <span
                        key={i}
                        className="aspect-square rounded-[3px] border border-[var(--border-primary)]"
                        style={{ background: 'color-mix(in srgb, var(--brand-clay) 46%, var(--bg-white))' }}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                )}
                {signature === 'flow' && (
                  <div className="flex items-center gap-1.5 mt-3 text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true">
                    <span className="px-2 py-0.5 rounded-md" style={{ background: 'var(--bg-muted)' }}>Excel</span>
                    <span style={{ color: 'var(--text-tertiary)' }}>→</span>
                    <span className="px-2 py-0.5 rounded-md" style={{ background: 'var(--bg-muted)' }}>Validate</span>
                    <span style={{ color: 'var(--text-tertiary)' }}>→</span>
                    <span className="px-2 py-0.5 rounded-md" style={{ background: 'var(--accent-warm-tint)', color: 'var(--text-primary)' }}>Shopify</span>
                  </div>
                )}
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
