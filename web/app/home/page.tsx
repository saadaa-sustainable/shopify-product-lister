import Link from 'next/link'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import {
  Upload, Copy, Sparkles, Library, Palette, ImageIcon, Users, Settings, ArrowUpRight,
  type LucideIcon,
} from 'lucide-react'

type Size = 'hero' | 'wide' | 'tall' | 'normal'
type Accent = 'reef' | 'rainbow' | 'violet' | 'amber' | 'cyan' | 'emerald' | 'ink' | 'pink'
type Tile = {
  href: string
  label: string
  description: string
  icon: LucideIcon
  roles: string[]
  size: Size
  accent: Accent
  signature?: 'swatches' | 'flow' | 'grid'
}

// Bento tiles — varied sizes pack into a dense 4-col grid on desktop, stack on
// mobile. `signature` adds a small live motif that makes each tile distinct.
// `accent` gives each tool its own signature gradient identity.
const TILES: Tile[] = [
  { href: '/dashboard',                   label: 'Upload',           description: 'Turn a filled Excel sheet into live Shopify drafts. Validate, then publish to every channel.', icon: Upload,   roles: ['admin', 'uploader'],            size: 'hero',   accent: 'reef',    signature: 'flow' },
  { href: '/colors',                      label: 'Colors',           description: 'Browse the swatch library. Tap any colour to copy its value.', icon: Palette,  roles: ['admin', 'uploader', 'graphic'], size: 'tall',   accent: 'rainbow', signature: 'swatches' },
  { href: '/duplicate',                   label: 'Duplicate',        description: 'Clone products with new titles, tags, and prices.', icon: Copy,     roles: ['admin', 'uploader'],            size: 'normal', accent: 'violet' },
  { href: '/collections',                 label: 'Collections',      description: 'Create, find, and edit collection metafields.', icon: Library,  roles: ['admin', 'uploader'],            size: 'normal', accent: 'amber',   signature: 'grid' },
  { href: '/duplicate?mode=color-launch', label: 'New Color Launch', description: 'Launch new colorways across a whole product family in one run.', icon: Sparkles, roles: ['admin', 'uploader'],            size: 'wide',   accent: 'pink',    signature: 'swatches' },
  { href: '/graphic',                     label: 'Images',           description: 'Upload, reorder, and rename product images.', icon: ImageIcon, roles: ['admin', 'graphic'],            size: 'normal', accent: 'cyan' },
  { href: '/customer-tagger',             label: 'Tag Customers',    description: 'Tag customers by their order history.', icon: Users,    roles: ['admin'],                        size: 'normal', accent: 'emerald' },
  { href: '/admin',                       label: 'Admin',            description: 'Manage team members and access.', icon: Settings, roles: ['admin'],                        size: 'normal', accent: 'ink' },
]

// Reef Aurora accent palette — recolored swatch motif (cyan → teal → emerald + contrast accents)
const SWATCHES = [
  'var(--reef-cyan)',
  'var(--reef-teal)',
  'var(--reef-emerald)',
  'var(--accent-violet)',
  'var(--accent-amber)',
  'var(--accent-pink)',
]

// Per-accent identity: top-edge bar gradient, icon chip gradient, hover glow tint.
const ACCENTS: Record<Accent, { bar: string; chip: string; glow: string; chipFg: string }> = {
  reef: {
    bar:  'linear-gradient(90deg, var(--reef-cyan), var(--reef-teal), var(--reef-emerald))',
    chip: 'linear-gradient(135deg, var(--reef-cyan), var(--reef-teal), var(--reef-emerald))',
    glow: 'color-mix(in srgb, var(--reef-cyan) 26%, transparent)',
    chipFg: '#FFFFFF',
  },
  rainbow: {
    bar:  'linear-gradient(90deg, var(--reef-cyan), var(--reef-emerald), var(--accent-amber), var(--accent-pink), var(--accent-violet))',
    chip: 'linear-gradient(135deg, var(--reef-cyan), var(--accent-violet), var(--accent-pink))',
    glow: 'color-mix(in srgb, var(--accent-pink) 22%, transparent)',
    chipFg: '#FFFFFF',
  },
  violet: {
    bar:  'linear-gradient(90deg, var(--accent-violet), color-mix(in srgb, var(--accent-violet) 55%, var(--reef-cyan)))',
    chip: 'linear-gradient(135deg, var(--accent-violet), color-mix(in srgb, var(--accent-violet) 60%, var(--reef-cyan)))',
    glow: 'color-mix(in srgb, var(--accent-violet) 26%, transparent)',
    chipFg: '#FFFFFF',
  },
  amber: {
    bar:  'linear-gradient(90deg, var(--accent-amber), color-mix(in srgb, var(--accent-amber) 55%, var(--accent-pink)))',
    chip: 'linear-gradient(135deg, var(--accent-amber), color-mix(in srgb, var(--accent-amber) 60%, var(--accent-pink)))',
    glow: 'color-mix(in srgb, var(--accent-amber) 26%, transparent)',
    chipFg: '#FFFFFF',
  },
  cyan: {
    bar:  'linear-gradient(90deg, var(--reef-cyan), var(--reef-teal))',
    chip: 'linear-gradient(135deg, var(--reef-cyan), var(--reef-teal))',
    glow: 'color-mix(in srgb, var(--reef-cyan) 26%, transparent)',
    chipFg: '#FFFFFF',
  },
  emerald: {
    bar:  'linear-gradient(90deg, var(--reef-teal), var(--reef-emerald))',
    chip: 'linear-gradient(135deg, var(--reef-teal), var(--reef-emerald))',
    glow: 'color-mix(in srgb, var(--reef-emerald) 26%, transparent)',
    chipFg: '#FFFFFF',
  },
  pink: {
    bar:  'linear-gradient(90deg, var(--accent-pink), var(--accent-violet))',
    chip: 'linear-gradient(135deg, var(--accent-pink), var(--accent-violet))',
    glow: 'color-mix(in srgb, var(--accent-pink) 26%, transparent)',
    chipFg: '#FFFFFF',
  },
  ink: {
    bar:  'linear-gradient(90deg, #0E3739, #07292B)',
    chip: 'linear-gradient(135deg, #0E3739, #041A1C)',
    glow: 'color-mix(in srgb, var(--reef-teal) 20%, transparent)',
    chipFg: '#FFFFFF',
  },
}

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
      <div className="mb-6 sm:mb-8 animate-spring-up">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight font-display" style={{ color: 'var(--text-primary)' }}>
          Welcome back, <span className="text-brand-gradient">{user.name.split(' ')[0]}</span>
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-tertiary)' }}>Pick a tool to get started.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 lg:auto-rows-[164px] gap-3 sm:gap-4 [grid-auto-flow:dense]">
        {tiles.map(({ href, label, description, icon: Icon, size, accent, signature }, idx) => {
          const hero = size === 'hero'
          const a = ACCENTS[accent]
          return (
            <Link
              key={href}
              href={href}
              className={`group relative glass-card glass-card-hover overflow-hidden flex flex-col p-4 sm:p-5 active:scale-[0.99] animate-spring-up ${SPAN[size]} ${size === 'normal' || size === 'wide' ? 'min-h-[164px]' : ''}`}
              style={{ animationDelay: `${Math.min(idx * 60, 480)}ms` }}
            >
              {/* signature top-edge accent — animated pan on the hero tile */}
              <span
                className={`pointer-events-none absolute inset-x-0 top-0 ${hero ? 'h-1.5 brand-gradient-animated' : 'h-1'}`}
                style={hero ? undefined : { background: a.bar }}
                aria-hidden="true"
              />

              {/* hover accent glow */}
              <span
                className="pointer-events-none absolute -top-16 -right-16 w-44 h-44 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                style={{ background: `radial-gradient(circle, ${a.glow}, transparent 70%)` }}
                aria-hidden="true"
              />

              <div className="flex items-start justify-between relative">
                <div
                  className={`rounded-2xl flex items-center justify-center flex-shrink-0 transition-transform duration-300 group-hover:scale-105 ${hero ? 'w-14 h-14' : 'w-11 h-11'}`}
                  style={{
                    background: a.chip,
                    boxShadow: `0 6px 18px -6px ${a.glow}`,
                    border: '1px solid rgba(255, 255, 255, 0.18)',
                  }}
                >
                  <Icon className={hero ? 'w-7 h-7' : 'w-[22px] h-[22px]'} style={{ color: a.chipFg }} aria-hidden="true" />
                </div>
                <ArrowUpRight
                  className="w-5 h-5 opacity-0 -translate-y-1 translate-x-1 transition-all duration-200 group-hover:opacity-100 group-hover:translate-y-0 group-hover:translate-x-0"
                  style={{ color: 'var(--text-tertiary)' }}
                  aria-hidden="true"
                />
              </div>

              <div className="mt-auto pt-4 relative">
                <h3 className={`font-bold tracking-tight font-display ${hero ? 'text-xl' : 'text-base'}`} style={{ color: 'var(--text-primary)' }}>{label}</h3>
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
                      <span
                        key={i}
                        className="aspect-square rounded-[3px]"
                        style={{ background: 'color-mix(in srgb, var(--accent-amber) 32%, transparent)' }}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                )}
                {signature === 'flow' && (
                  <div className="flex items-center gap-1.5 mt-3 text-[11px] font-semibold" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true">
                    <span className="px-2 py-0.5 rounded-md" style={{ background: 'var(--bg-muted)' }}>Excel</span>
                    <span style={{ color: 'var(--reef-cyan)' }}>→</span>
                    <span className="px-2 py-0.5 rounded-md" style={{ background: 'var(--bg-muted)' }}>Validate</span>
                    <span style={{ color: 'var(--reef-teal)' }}>→</span>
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
