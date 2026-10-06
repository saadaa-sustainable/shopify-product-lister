import Link from 'next/link'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { CoverRing, InstTile, PageHero, Panel, StatStrip, Status, StickyTabs, type Stat } from '@/components/kit'
import { NAV_ITEMS, type NavId, type NavItem } from '@/lib/nav-items'
import { fetchProductMasterFamilies, fetchProductTaxonomyCounts } from '@/lib/product-master-data'
import { listTaxonomy } from '@/lib/product-taxonomy'
import { countsByField, taxonomyErrors } from '@/lib/master-hub'
import { clientFromEnv } from '@/lib/shopify-client'
import { readUploadHistory } from '@/lib/upload-history'
import { readLaunchHistory } from '@/lib/color-launch-history'
import { homeFacts, toolFact } from '@/lib/home-facts'

export const dynamic = 'force-dynamic'

/** What each tool does, one line (hidden on phones). */
const DOES: Partial<Record<NavId, string>> = {
  dashboard: 'Excel → validated Shopify drafts in 4 steps',
  duplicate: 'Clone products with a new suffix, tag and price',
  'color-launch': 'Add colourways across a product family',
  collections: 'Create collections and edit their metafields',
  colors: 'Swatch library vs colours in product photos',
  graphic: 'Order, rename to SKU, add and remove images',
  'prelaunch-pricing': 'Display-only launch prices + launch checklist',
  'pdp-categories': 'Which collection drives FAQ + breadcrumb',
  'home-nav': 'The storefront drawer, staged then pushed',
  'product-master': 'Product warehouse + taxonomy codes',
  'size-charts': 'Measurement guides and who gets them',
  bundles: 'Pick Any N combos and what is inside',
  subpages: 'Nightly product order of the Shop All pages',
  'customer-tagger': 'Tags from order history, previewed first',
  admin: 'Who can sign in and what each role reaches',
  changelog: 'Every change the website team shipped',
}

const GROUPS: { title: string; tone: string; has: (n: NavItem) => boolean }[] = [
  { title: 'Create and launch', tone: 'var(--k-tone-amber)', has: n => n.group === 'Create' },
  { title: 'Manage catalog', tone: 'var(--k-tone-green)', has: n => n.group === 'Catalog' },
  { title: 'Operations', tone: 'var(--k-tone-violet)', has: n => n.group === 'Customers' || n.group === 'Settings' || n.id === 'changelog' },
]

/** The nightly job's tasks, in run order (app/api/cron/nightly; vercel.json cron 20:30 UTC). */
const NIGHTLY = ['Size charts', 'Most Loved tabs', 'Discover map', 'Loox reviews', 'Shop All sub-pages', 'Broken Inventory']

/** Resolves to null on error or after `ms`, so one slow source never blocks the page. */
async function settle<T>(fn: () => Promise<T>, ms = 4000): Promise<T | null> {
  try {
    return await Promise.race([fn(), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))])
  } catch {
    return null
  }
}

export default async function HomePage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  const can = (href: string) => NAV_ITEMS.some(n => n.href === href && n.roles.includes(user.role))
  const canUpload = can('/dashboard')

  const [families, uploads, launches, taxErrors] = await Promise.all([
    settle(fetchProductMasterFamilies),
    canUpload ? settle(async () => (await readUploadHistory(clientFromEnv())).history) : null,
    canUpload ? settle(async () => (await readLaunchHistory(clientFromEnv())).history) : null,
    can('/product-master')
      ? settle(async () => {
          // Counts first: it throws synchronously when Supabase is not configured, before listTaxonomy starts.
          const [counts, taxonomy] = await Promise.all([fetchProductTaxonomyCounts(), listTaxonomy()])
          return taxonomyErrors(taxonomy, countsByField(counts)).length
        })
      : null,
  ])
  const facts = homeFacts(families, uploads, launches)

  const now = new Date()
  const hour = Number(now.toLocaleString('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }))
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const today = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })

  const n = (v: number) => v.toLocaleString('en-IN')
  const stats: Stat[] = [
    ...(facts.catalog ? [
      { value: n(facts.catalog.codes), label: 'product codes', tone: 'var(--k-tone-blue)' },
      { value: n(facts.catalog.variants), label: 'variants', tone: 'var(--k-tone-green)' },
      { value: n(facts.catalog.colourways), label: 'colourways', tone: 'var(--k-tone-violet)' },
    ] : []),
    ...(facts.uploads ? [{ value: n(facts.uploads.runs), label: 'uploads logged', tone: 'var(--k-tone-amber)' }] : []),
    ...(facts.launches ? [{ value: n(facts.launches.runs), label: 'colour launches', tone: 'var(--k-rust)' }] : []),
  ]

  const lastUpload = facts.uploads?.last
  const attention = [
    { count: facts.catalog?.missingTags ?? 0, what: 'Product codes missing taxonomy tags', where: 'Master Hub · Error Portal', href: '/product-master' },
    { count: taxErrors ?? 0, what: 'Taxonomy values with no products', where: 'Master Hub · Error Portal', href: '/product-master' },
    { count: (lastUpload?.failed ?? 0) + (lastUpload?.partial ?? 0), what: 'Rows to re-run from the last upload', where: `Upload · ${lastUpload?.filename ?? 'last batch'}`, href: '/dashboard#history' },
    { count: facts.launches?.drafts ?? 0, what: 'Colour launch runs still in draft', where: 'New Color Launch · set live or undo', href: '/color-launch#history' },
  ].filter(a => a.count > 0 && can(a.href.split('#')[0]))

  const tools = NAV_ITEMS.filter(item => item.id !== 'home' && item.roles.includes(user.role))
  let delay = 0

  return (
    <div data-home-layout="workspace-directory" className="space-y-6">
      <PageHero
        glyph="home"
        kicker={`Workspace · ${today}`}
        title={`${greeting}, ${user.name.split(' ')[0]}.`}
        text="Every product's journey through the Lister: a sheet becomes drafts, gets colours, images and a size chart, then goes live. Every Shopify write is previewed and confirmed first."
        actions={<>
          {canUpload
            ? <Link href="/dashboard" className="k-btn k-btn--y">Start catalog upload</Link>
            : <Link href="/graphic" className="k-btn k-btn--y">Manage product images</Link>}
          <Link href="/changelog" className="k-btn">Open change log</Link>
        </>}
        art={facts.catalog && (
          <div className="grid grid-cols-3 gap-2 rounded-[18px] border border-dashed border-[var(--k-hero-line)] bg-[radial-gradient(120%_140%_at_50%_0%,var(--k-cream-3),var(--k-cream-4)_70%)] p-3 sm:gap-3 sm:p-[18px]">
            {facts.catalog.coverage.map((c, i) => (
              <CoverRing key={c.label} value={c.pct} label={c.label} sub={`${n(c.mapped)} mapped`} size={88}
                color={['#A16207', 'var(--k-rust)', 'var(--k-green)'][i]} delayMs={i * 140} />
            ))}
          </div>
        )}
      />

      {stats.length > 0 && <StatStrip label="Catalogue" items={stats} />}

      <StickyTabs items={[
        { id: 'tools', label: 'All tools' },
        { id: 'attention', label: 'Needs attention', count: attention.length || undefined },
        { id: 'tonight', label: 'Tonight' },
      ]} />

      <div className="flex flex-wrap items-start gap-[18px]">
        <div id="tools" className="flex min-w-0 scroll-mt-16 flex-col gap-[18px]" style={{ flex: '999 1 560px' }}>
          {GROUPS.map(g => {
            const list = tools.filter(g.has)
            if (!list.length) return null
            return (
              <section key={g.title} className="flex flex-col gap-[10px]">
                <h2 className="m-0 flex items-center gap-[10px]">
                  <span className="k-cap">{g.title}</span>
                  <span className="h-px flex-1 bg-[var(--k-line-3)]" />
                  <span className="text-[12px] font-normal text-[var(--k-mute-2)]">{list.length} tool{list.length === 1 ? '' : 's'}</span>
                </h2>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fill,minmax(230px,1fr))]">
                  {list.map(t => (
                    <InstTile key={t.id} href={t.href} glyph={t.glyph} name={t.label} does={DOES[t.id]}
                      fact={toolFact(t.id, facts)} tone={g.tone} delayMs={delay++ * 40} />
                  ))}
                </div>
              </section>
            )
          })}
        </div>

        <aside className="flex min-w-0 flex-col gap-4" style={{ flex: '1 1 320px' }}>
          <Panel id="attention" className="scroll-mt-16" glyph="alert" title="Needs attention" sub="Live counts — tap one to go there">
            {attention.length ? (
              <div className="flex flex-col gap-2">
                {attention.map(a => (
                  <Link key={a.what} href={a.href} className="k-row k-hl">
                    <span className="min-w-[40px] text-right text-[22px] font-extrabold tabular-nums text-[var(--k-rust)]">{n(a.count)}</span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[13.5px] font-bold">{a.what}</span>
                      <span className="text-[12px] text-[var(--k-mute-2)]">{a.where}</span>
                    </span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--k-sand)" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                  </Link>
                ))}
              </div>
            ) : (
              <Status>Nothing needs attention right now</Status>
            )}
          </Panel>

          <Panel id="tonight" className="scroll-mt-16" soft glyph="alarm" title="Tonight, 2:00 AM IST" sub={`Nightly job · ${NIGHTLY.length} tasks, one after another`}>
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {NIGHTLY.map((t, i) => (
                <li key={t} className="flex items-center gap-[10px] text-[13px] font-bold">
                  <span className="inline-flex h-6 w-6 flex-none items-center justify-center rounded-full border-[1.6px] border-[var(--k-ink)] bg-[var(--k-paper)] text-[11px] font-extrabold">{i + 1}</span>
                  {t}
                  <span className="h-px flex-1 border-t-[1.5px] border-dotted border-[var(--k-line-hover)]" />
                  {i === 0 && <span className="text-[11.5px] font-semibold text-[var(--k-mute-2)]">2:00 AM</span>}
                </li>
              ))}
            </ol>
            {can('/subpages') && (
              <Link href="/subpages" className="mt-2 inline-flex min-h-[44px] items-center text-[13px] font-extrabold text-[var(--k-brown)] no-underline">See the nightly sub-page runs →</Link>
            )}
          </Panel>
        </aside>
      </div>
    </div>
  )
}
