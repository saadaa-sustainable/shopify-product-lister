import Link from 'next/link'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { BadgePercent, Layers,
  Upload, Copy, Sparkles, Library, Palette, ImageIcon, Users, Settings,
  ArrowRight, FileSpreadsheet, History, CheckCircle2, Store, ArrowLeftRight, type LucideIcon,
} from 'lucide-react'

type ToolGroup = 'create' | 'catalog' | 'operations'
type Tool = {
  href: string
  label: string
  description: string
  icon: LucideIcon
  roles: string[]
  group: ToolGroup
  accent: string
}

const TOOLS: Tool[] = [
  { href: '/duplicate', label: 'Duplicate products', description: 'Clone products with updated titles, tags, and prices.', icon: Copy, roles: ['admin', 'uploader'], group: 'create', accent: 'var(--accent-violet)' },
  { href: '/color-launch', label: 'Launch a new color', description: 'Create a colorway across a selected product family.', icon: Sparkles, roles: ['admin', 'uploader'], group: 'create', accent: 'var(--accent-pink)' },
  { href: '/collections', label: 'Collections', description: 'Create collections and maintain their metafields.', icon: Library, roles: ['admin', 'uploader'], group: 'catalog', accent: 'var(--accent-amber)' },
  { href: '/colors', label: 'Color library', description: 'Compare Shopify swatches with colors sampled from product images.', icon: Palette, roles: ['admin', 'uploader', 'graphic'], group: 'catalog', accent: 'var(--accent-sky)' },
  { href: '/graphic', label: 'Product images', description: 'Upload, reorder, rename, and remove product imagery.', icon: ImageIcon, roles: ['admin', 'graphic'], group: 'catalog', accent: 'var(--success-mid)' },
  { href: '/subpages', label: 'Shop All sub-pages', description: 'Preview and sync the nightly product snapshots behind the gender sub-pages.', icon: Layers, roles: ['admin', 'uploader'], group: 'catalog', accent: 'var(--accent-violet)' },
  { href: '/prelaunch-pricing', label: 'Pre-launch pricing', description: 'Set display-only launch prices on all products carrying a style tag.', icon: BadgePercent, roles: ['admin', 'uploader'], group: 'operations', accent: 'var(--accent-pink)' },
  { href: '/customer-tagger', label: 'Tag customers', description: 'Preview and apply customer tags from order history.', icon: Users, roles: ['admin'], group: 'operations', accent: 'var(--success-mid)' },
  { href: '/changelog', label: 'Website change log', description: 'Every change the website team shipped, live from the master change log sheet.', icon: History, roles: ['admin', 'uploader', 'graphic'], group: 'operations', accent: 'var(--accent-sky)' },
  { href: '/admin', label: 'Team access', description: 'Manage users, roles, and account access.', icon: Settings, roles: ['admin'], group: 'operations', accent: 'var(--text-mid)' },
]

function ToolRow({ tool }: { tool: Tool }) {
  const Icon = tool.icon
  return (
    <li>
      <Link
        href={tool.href}
        className="group flex min-h-[88px] items-center gap-4 border-b border-[var(--border-soft)] px-1 py-4 last:border-b-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-muted)]" style={{ color: tool.accent }}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-sm font-bold text-[var(--text-primary)] sm:text-base">{tool.label}</span>
          <span className="mt-1 block max-w-[52ch] text-xs leading-relaxed text-[var(--text-tertiary)] sm:text-sm">{tool.description}</span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
      </Link>
    </li>
  )
}

export default async function HomePage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  const visible = TOOLS.filter(tool => tool.roles.includes(user.role))
  const canUpload = user.role === 'admin' || user.role === 'uploader'
  const primaryFlow = canUpload
    ? [
        { icon: FileSpreadsheet, title: 'Import Excel', detail: 'Choose the completed catalog sheet.' },
        { icon: CheckCircle2, title: 'Validate', detail: 'Review products, images, and metafields.' },
        { icon: Store, title: 'Publish drafts', detail: 'Confirm before Shopify receives changes.' },
      ]
    : [
        { icon: ImageIcon, title: 'Find products', detail: 'Search by tag, title, vendor, or status.' },
        { icon: ArrowLeftRight, title: 'Arrange imagery', detail: 'Upload, preview, rename, and reorder images.' },
        { icon: CheckCircle2, title: 'Confirm changes', detail: 'Review destructive actions before Shopify updates.' },
      ]

  return (
    <div data-home-layout="workspace-directory" className="mx-auto max-w-7xl space-y-6 sm:space-y-8">
      <section className="overflow-hidden rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-white)] shadow-[var(--shadow-sm)]">
        <div className="grid lg:grid-cols-[1.25fr_0.75fr]">
          <div className="px-5 py-7 sm:px-8 sm:py-9 lg:px-10 lg:py-11">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--text-link)]">Workspace</p>
            <h2 className="mt-3 max-w-[18ch] font-display text-3xl font-bold tracking-[-0.035em] text-[var(--text-primary)] sm:text-4xl">
              Welcome back, {user.name.split(' ')[0]}.
            </h2>
            <p className="mt-3 max-w-[58ch] text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Choose a workflow below. Each tool keeps Shopify changes reviewable before anything is written.
            </p>

            {canUpload ? (
              <Link
                href="/dashboard"
                className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-5 text-sm font-bold text-[var(--primary-foreground)] shadow-[var(--shadow-xs)] transition-[transform,background-color] duration-200 hover:bg-[var(--brand-hover)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Start catalog upload
              </Link>
            ) : (
              <Link
                href="/graphic"
                className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-5 text-sm font-bold text-[var(--primary-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
              >
                <ImageIcon className="h-4 w-4" aria-hidden="true" />
                Manage product images
              </Link>
            )}
          </div>

          <div className="border-t border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-5 sm:p-7 lg:border-l lg:border-t-0 lg:p-8">
            <p className="text-xs font-bold text-[var(--text-secondary)]">{canUpload ? 'Catalog upload flow' : 'Image workflow'}</p>
            <ol className="mt-5 space-y-4" aria-label={canUpload ? 'Catalog upload flow' : 'Image workflow'}>
              {primaryFlow.map(({ icon: Icon, title, detail }, index) => (
                <li key={title} className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-warm)] bg-[var(--bg-white)] text-[var(--text-link)]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-sm font-bold text-[var(--text-primary)]"><span className="mr-2 font-mono text-xs text-[var(--text-tertiary)]">0{index + 1}</span>{title}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-[var(--text-tertiary)]">{detail}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {(['create', 'catalog'] as const).map(group => {
          const tools = visible.filter(tool => tool.group === group)
          if (!tools.length) return null
          return (
            <section key={group} className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-5 py-5 shadow-[var(--shadow-xs)] sm:px-7">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">{group === 'create' ? 'Create and launch' : 'Manage catalog'}</h2>
                <span className="font-mono text-xs text-[var(--text-tertiary)]">{tools.length} tools</span>
              </div>
              <ul className="mt-2" aria-label={group === 'create' ? 'Create and launch tools' : 'Catalog tools'}>
                {tools.map(tool => <ToolRow key={tool.href} tool={tool} />)}
              </ul>
            </section>
          )
        })}
      </div>

      {visible.some(tool => tool.group === 'operations') && (
        <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-5 py-5 shadow-[var(--shadow-xs)] sm:px-7">
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">Operations</h2>
          <ul className="mt-2 grid gap-x-8 md:grid-cols-2" aria-label="Operations tools">
            {visible.filter(tool => tool.group === 'operations').map(tool => <ToolRow key={tool.href} tool={tool} />)}
          </ul>
        </section>
      )}
    </div>
  )
}
