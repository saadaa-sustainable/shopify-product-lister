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

// Bento tiles — varied sizes pack into a dense 4-col grid on desktop, stack on
// mobile. `signature` adds a small live motif that makes each tile distinct.
const TILES: Tile[] = [
  { href: '/dashboard',                   label: 'Upload',           description: 'Turn a filled Excel sheet into live Shopify drafts. Validate, then publish to every channel.', icon: Upload,   roles: ['admin', 'uploader'],            size: 'hero',   signature: 'flow' },
  { href: '/colors',                      label: 'Colors',           description: 'Browse the swatch library. Tap any colour to copy its value.', icon: Palette,  roles: ['admin', 'uploader', 'graphic'], size: 'tall',   signature: 'swatches' },
  { href: '/duplicate',                   label: 'Duplicate',        description: 'Clone products with new titles, tags, and prices.', icon: Copy,     roles: ['admin', 'uploader'],            size: 'normal' },
  { href: '/collections',                 label: 'Collections',      description: 'Create, find, and edit collection metafields.', icon: Library,  roles: ['admin', 'uploader'],            size: 'normal', signature: 'grid' },
  { href: '/duplicate?mode=color-launch', label: 'New Color Launch', description: 'Launch new colorways across a whole product family in one run.', icon: Sparkles, roles: ['admin', 'uploader'],            size: 'wide',   signature: 'swatches' },
  { href: '/graphic',                     label: 'Images',           description: 'Upload, reorder, and rename product images.', icon: ImageIcon, roles: ['admin', 'graphic'],            size: 'normal' },
  { href: '/customer-tagger',             label: 'Tag Customers',    description: 'Tag customers by their order history.', icon: Users,    roles: ['admin'],                        size: 'normal' },
  { href: '/admin',                       label: 'Admin',            description: 'Manage team members and access.', icon: Settings, roles: ['admin'],                        size: 'normal' },
]

const SWATCHES = ['#F0C61E', '#E8927C', '#7CA982', '#6B8CBE', '#C77DAE', '#D9A441']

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
    <div className="max-w-6xl mx-auto px-1 sm:px-2 py-2 sm:py-4">
      <div className="mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Welcome back, {user.name.split(' ')[0]}
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-tertiary)' }}>Pick a tool to get started.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 lg:auto-rows-[164px] gap-3 sm:gap-4 [grid-auto-flow:dense]">
        {tiles.map(({ href, label, description, icon: Icon, size, signature }) => {
          const hero = size === 'hero'
          return (
            <Link
              key={href}
              href={href}
              className={`group relative solid-card overflow-hidden flex flex-col p-4 sm:p-5 transition-transform duration-200 hover:-translate-y-1 active:scale-[0.99] ${SPAN[size]} ${size === 'normal' || size === 'wide' ? 'min-h-[164px]' : ''}`}
            >
              {/* hover accent glow */}
              <span
                className="pointer-events-none absolute -top-16 -right-16 w-44 h-44 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                style={{ background: 'radial-gradient(circle, var(--accent-warm-tint), transparent 70%)' }}
                aria-hidden="true"
              />

              <div className="flex items-start justify-between relative">
                <div
                  className={`rounded-2xl flex items-center justify-center flex-shrink-0 ${hero ? 'w-14 h-14' : 'w-11 h-11'}`}
                  style={{ background: 'var(--accent-warm-tint)', border: '1px solid var(--border-warm)' }}
                >
                  <Icon className={hero ? 'w-7 h-7' : 'w-[22px] h-[22px]'} style={{ color: 'var(--text-primary)' }} aria-hidden="true" />
                </div>
                <ArrowUpRight
                  className="w-5 h-5 opacity-0 -translate-y-1 translate-x-1 transition-all duration-200 group-hover:opacity-100 group-hover:translate-y-0 group-hover:translate-x-0"
                  style={{ color: 'var(--text-tertiary)' }}
                  aria-hidden="true"
                />
              </div>

              <div className="mt-auto pt-4 relative">
                <h3 className={`font-bold tracking-tight ${hero ? 'text-xl' : 'text-base'}`} style={{ color: 'var(--text-primary)' }}>{label}</h3>
                <p className={`mt-1 leading-snug ${hero ? 'text-sm max-w-[34ch]' : 'text-xs'}`} style={{ color: 'var(--text-tertiary)' }}>{description}</p>

                {signature === 'swatches' && (
                  <div className="flex gap-1.5 mt-3">
                    {SWATCHES.slice(0, hero ? 6 : 5).map((c, i) => (
                      <span
                        key={i}
                        className="w-4 h-4 rounded-full ring-1 ring-black/5 transition-transform duration-200 group-hover:scale-110"
                        style={{ background: c, transitionDelay: `${i * 25}ms` }}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                )}
                {signature === 'grid' && (
                  <div className="grid grid-cols-3 gap-1 mt-3 w-12">
                    {Array.from({ length: 9 }).map((_, i) => (
                      <span key={i} className="aspect-square rounded-[3px]" style={{ background: 'var(--border-warm)' }} aria-hidden="true" />
                    ))}
                  </div>
                )}
                {signature === 'flow' && (
                  <div className="flex items-center gap-1.5 mt-3 text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true">
                    <span className="px-2 py-0.5 rounded-md" style={{ background: 'var(--bg-muted)' }}>Excel</span>
                    <span style={{ color: 'var(--accent-yellow)' }}>→</span>
                    <span className="px-2 py-0.5 rounded-md" style={{ background: 'var(--bg-muted)' }}>Validate</span>
                    <span style={{ color: 'var(--accent-yellow)' }}>→</span>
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
