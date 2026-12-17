'use client'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Eye, LayoutList, ListChecks, Search, SlidersHorizontal, SquareKanban } from 'lucide-react'
import type { TaxonomyRow } from '@/lib/product-taxonomy'
import type { OverviewItem, ProductMasterFamilyRow } from '@/lib/master-hub'
import { fetchFamilyOverview } from './api'
import { IdChip, KCard, Status } from '@/components/kit'
import { FamilyStrip } from './FamilyStrip'
import { ProductOverview } from './ProductOverview'
import { DiscontinueBadge, DiscontinueButton, DiscontinueDialog, type DiscontinueRequest } from './Discontinue'
import { codeVerdict, type CodeState } from '@/lib/discontinue'
import './master-hub.css'

const PAGE_SIZE = 60
const VIEW_STORAGE_KEY = 'product-master-view'

type ViewMode = 'list' | 'kanban'
type GroupBy = 'category' | 'sub_category' | 'fabric' | 'fit'

const GROUP_LABELS: Record<GroupBy, string> = {
  category: 'Master category',
  sub_category: 'Sub category',
  fabric: 'Fabric',
  fit: 'Fit',
}

interface ProductMasterDashboardProps {
  families: ProductMasterFamilyRow[]
  taxonomy: TaxonomyRow[]
  /** Product code → colour photos (first four). */
  images?: Record<string, string[]>
  /** Product code → discontinued colours; null when Shopify could not be read. */
  discontinued?: Record<string, CodeState> | null
  /** Sohan, Devesh and the founders: shows the Discontinue and Revert buttons. Everyone else sees badges only. */
  canDiscontinue?: boolean
}

/** One row/card per product code (base SKU) — the unit of this whole view. */
interface Family {
  base_sku: string
  title: string
  product_type: string
  category: string | null
  cat_nom: string | null
  sub_category: string | null
  sub_cat_nom: string | null
  fabric: string | null
  fabric_nom: string | null
  fit: string | null
  fit_nom: string | null
  status: string | null
  variants: number
  colors: number
  priceMin: number | null
  priceMax: number | null
  is_working: boolean
}

/** Taxonomy code chip on a card; unmapped dimensions show as a rust warning. */
function MiniChip({ code, label, dim }: { code: string | null; label: string | null; dim: string }) {
  if (!code && !label) return <span className="mh-chip warn" title={`${dim}: unmapped`}>! {dim}</span>
  return <span className="mh-chip" title={`${dim}: ${label ?? ''}`}>{code ?? label}</span>
}

function Chip({ code, label }: { code: string | null; label: string | null }) {
  if (!code && !label) return <span className="mh-chip warn">! unmapped</span>
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="mh-chip">{code ?? '—'}</span>
      <span className="text-[12px] text-[var(--k-ink-2)]">{label ?? ''}</span>
    </span>
  )
}

function StatusChip({ status }: { status: string | null }) {
  return status === 'ACTIVE' ? <Status tone="ok">Active</Status>
    : status === 'DRAFT' ? <Status tone="warn">Draft</Status>
    : status === 'ARCHIVED' ? <Status tone="muted">Archived</Status>
    : <Status tone="muted">Not in Shopify</Status>
}

// Per-column accent palette (kit tones) — cycles when a dimension has more columns.
const COLUMN_COLORS = ['#7B55B8', '#3F6FB5', '#4A8F5E', '#D99A1E', '#2E8494', '#B25A2B', '#8C5A2B', '#A16207']

const priceText = (f: Family) => {
  if (f.priceMin == null) return '—'
  return f.priceMin === f.priceMax ? `₹${f.priceMin}` : `₹${f.priceMin}–${f.priceMax}`
}

const taxOf = (f: Family) => [
  { label: 'Master category', code: f.cat_nom, value: f.category },
  { label: 'Sub category', code: f.sub_cat_nom, value: f.sub_category },
  { label: 'Fabric', code: f.fabric_nom, value: f.fabric },
  { label: 'Fit', code: f.fit_nom, value: f.fit },
]

export function ProductMasterDashboard({ families: familyRows, taxonomy, images = {}, discontinued = null, canDiscontinue = false }: ProductMasterDashboardProps) {
  const [view, setView] = useState<ViewMode>('kanban')
  const [groupBy, setGroupBy] = useState<GroupBy>('category')
  const [q, setQ] = useState('')
  const [master, setMaster] = useState('')
  const [sub, setSub] = useState('')
  const [fabric, setFabric] = useState('')
  const [fit, setFit] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [page, setPage] = useState(0)
  const [overviewFor, setOverviewFor] = useState<Family | null>(null)
  const [overviewItems, setOverviewItems] = useState<OverviewItem[]>([])
  const [overviewLoading, setOverviewLoading] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [discFilter, setDiscFilter] = useState<'' | 'yes' | 'no'>('')
  const [ask, setAsk] = useState<DiscontinueRequest | null>(null)
  // What this session wrote wins over the page's copy: Shopify's tag search trails a write by a few seconds.
  const [written, setWritten] = useState<Record<string, CodeState>>({})
  const [overviewReload, setOverviewReload] = useState(0)
  const stateOf = (code: string): CodeState | undefined => written[code] ?? discontinued?.[code]
  const codeAction = (f: Family) => {
    const all = codeVerdict(stateOf(f.base_sku)) === 'all'
    return (
      <DiscontinueButton action={all ? 'revert' : 'discontinue'}
        onClick={() => setAsk({ action: all ? 'revert' : 'discontinue', level: 'code', code: f.base_sku, label: `${f.product_type || f.title || 'Product'}, all colours` })}>
        {all ? 'Revert' : codeVerdict(stateOf(f.base_sku)) === 'some' ? 'Discontinue all' : 'Discontinue'}
      </DiscontinueButton>
    )
  }

  // Remember the chosen view on this device.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(VIEW_STORAGE_KEY)
      if (stored === 'kanban' || stored === 'list') setView(stored)
    } catch {}
  }, [])
  const switchView = (v: ViewMode) => {
    setView(v)
    try { window.localStorage.setItem(VIEW_STORAGE_KEY, v) } catch {}
  }

  // Initial payload is already one compact Supabase row per product family.
  const allFamilies = useMemo<Family[]>(() => familyRows.map(row => ({
    base_sku: row.base_sku,
    title: row.title ?? '',
    product_type: row.product_type ?? '',
    category: row.category,
    cat_nom: row.cat_nom,
    sub_category: row.sub_category,
    sub_cat_nom: row.sub_cat_nom,
    fabric: row.fabric,
    fabric_nom: row.fabric_nom,
    fit: row.fit,
    fit_nom: row.fit_nom,
    status: row.status,
    variants: row.variants,
    colors: row.colors,
    priceMin: row.price_min,
    priceMax: row.price_max,
    is_working: row.is_working,
  })), [familyRows])

  const eligibleRows = useMemo(
    () => familyRows.filter(row => showArchived || statusFilter === 'ARCHIVED' || row.is_working),
    [familyRows, showArchived, statusFilter],
  )

  const masterOptions = useMemo(
    () => Array.from(new Set(eligibleRows.map(row => row.category).filter(Boolean))).sort() as string[],
    [eligibleRows],
  )
  const subOptions = taxonomy.filter(t => t.kind === 'sub_category' && t.is_active)
  const fabricOptions = taxonomy.filter(t => t.kind === 'fabric' && t.is_active)
  const fitOptions = taxonomy.filter(t => t.kind === 'fit' && t.is_active)

  const filteredRows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return eligibleRows.filter(row => {
      if (master && row.category !== master) return false
      if (sub && row.sub_category !== sub) return false
      if (fabric && row.fabric !== fabric) return false
      if (fit && row.fit !== fit) return false
      if (statusFilter && row.status !== statusFilter) return false
      if (discFilter && (codeVerdict(written[row.base_sku] ?? discontinued?.[row.base_sku]) !== 'none') !== (discFilter === 'yes')) return false
      if (needle && !row.search_text.includes(needle)) return false
      return true
    })
  }, [eligibleRows, q, master, sub, fabric, fit, statusFilter, discFilter, written, discontinued])

  const filteredCodes = useMemo(() => new Set(filteredRows.map(row => row.base_sku)), [filteredRows])
  const families = useMemo(
    () => allFamilies.filter(family => filteredCodes.has(family.base_sku)),
    [allFamilies, filteredCodes],
  )

  // A different product code starts from an empty overlay; a reload after a write keeps the cards in place.
  useEffect(() => { setOverviewItems([]) }, [overviewFor])
  useEffect(() => {
    if (!overviewFor) return
    let cancelled = false
    setOverviewLoading(true)
    fetchFamilyOverview(overviewFor.base_sku, !overviewFor.is_working)
      .then(items => { if (!cancelled) setOverviewItems(items) })
      .catch(() => { if (!cancelled) setOverviewItems([]) })
      .finally(() => { if (!cancelled) setOverviewLoading(false) })
    return () => { cancelled = true }
  }, [overviewFor, overviewReload])

  // The kanban shows every family. Paging it split the board by sort order —
  // page 1 was all SD* (women) codes, page 2 the men/unisex ones — so columns
  // looked complete when they weren't and the men's categories only appeared
  // after "Next". Columns scroll vertically on their own; only the list pages.
  const pages = view === 'kanban' ? 1 : Math.max(1, Math.ceil(families.length / PAGE_SIZE))
  const safePage = Math.min(page, pages - 1)
  const visible = view === 'kanban' ? families : families.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  const kanbanColumns = useMemo(() => {
    const order: string[] =
      groupBy === 'category' ? masterOptions
      : groupBy === 'sub_category' ? subOptions.map(t => t.label)
      : groupBy === 'fabric' ? fabricOptions.map(t => t.label)
      : fitOptions.map(t => t.label)
    const buckets = new Map<string, Family[]>()
    for (const f of visible) {
      const value = f[groupBy] ?? 'Unmapped'
      buckets.set(value, [...(buckets.get(value) ?? []), f])
    }
    const cols = order
      .filter(label => buckets.has(label))
      .map(label => ({ label, items: buckets.get(label)! }))
    if (buckets.has('Unmapped')) cols.push({ label: 'Unmapped', items: buckets.get('Unmapped')! })
    return cols
  }, [visible, groupBy, masterOptions, subOptions, fabricOptions, fitOptions])

  const resetPage = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  const activeFilters = [master, sub, fabric, fit, statusFilter, discFilter].filter(Boolean).length + (showArchived ? 1 : 0)

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar: view, grouping, search; the five filters fold behind "Filters". */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-[12px] border border-[var(--k-line)] bg-[var(--k-paper)] p-[4px]" role="group" aria-label="Board view">
          {([['list', <LayoutList key="l" size={14} aria-hidden />, 'List'], ['kanban', <SquareKanban key="k" size={14} aria-hidden />, 'Kanban']] as const).map(([mode, icon, label]) => (
            <button key={mode} type="button" onClick={() => switchView(mode)} aria-pressed={view === mode}
              className={view === mode ? 'k-btn on !min-h-[34px]' : 'k-btn !min-h-[34px] !border-transparent'}>
              {icon} {label}
            </button>
          ))}
        </div>
        {view === 'kanban' && (
          <select value={groupBy} onChange={e => setGroupBy(e.target.value as GroupBy)} className="k-field !w-auto !min-h-10 !rounded-[12px] font-semibold" aria-label="Group kanban by">
            {(Object.keys(GROUP_LABELS) as GroupBy[]).map(k => (
              <option key={k} value={k}>Group: {GROUP_LABELS[k]}</option>
            ))}
          </select>
        )}
        <label className="k-search min-w-0 flex-[1_1_220px]">
          <Search size={15} aria-hidden />
          <input type="search" value={q} onChange={e => { setQ(e.target.value); setPage(0) }} placeholder="Search code / SKU / title / colour" aria-label="Search products" />
        </label>
        <button type="button" className={showFilters ? 'k-btn on' : 'k-btn'} onClick={() => setShowFilters(v => !v)} aria-expanded={showFilters} aria-controls="mh-filters">
          <SlidersHorizontal size={14} aria-hidden /> Filters{activeFilters > 0 && ` · ${activeFilters}`}
        </button>
        {canDiscontinue && (
          <button type="button" className="k-btn" onClick={() => setAsk({ action: 'discontinue', level: 'sheet' })} title="The finalised list in the FY26-27 Production Sheet, checked against Shopify">
            <ListChecks size={14} aria-hidden /> Discontinue list
          </button>
        )}
        <span className="text-[12px] text-[var(--k-mute)]">{families.length} product codes</span>
      </div>
      {discontinued === null && (
        <p role="status" className="m-0 text-[12px] text-[var(--k-mute)]">Shopify did not answer, so discontinued badges are missing on this page. The buttons still check Shopify before they write.</p>
      )}

      {showFilters && (
        <div id="mh-filters" className="k-panel k-panel--soft grid grid-cols-2 gap-2 !p-3 sm:grid-cols-3 lg:grid-cols-4 lg:items-center min-[1400px]:grid-cols-7">
          <select value={master} onChange={e => resetPage(setMaster)(e.target.value)} className="k-field" aria-label="Master category">
            <option value="">Master category — all</option>
            {masterOptions.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={sub} onChange={e => resetPage(setSub)(e.target.value)} className="k-field" aria-label="Sub category">
            <option value="">Sub category — all</option>
            {subOptions.map(t => <option key={t.row_id} value={t.label}>{t.label} ({t.code})</option>)}
          </select>
          <select value={fabric} onChange={e => resetPage(setFabric)(e.target.value)} className="k-field" aria-label="Fabric">
            <option value="">Fabric — all</option>
            {fabricOptions.map(t => <option key={t.row_id} value={t.label}>{t.label} ({t.code})</option>)}
          </select>
          <select value={fit} onChange={e => resetPage(setFit)(e.target.value)} className="k-field" aria-label="Fit">
            <option value="">Fit — all</option>
            {fitOptions.map(t => <option key={t.row_id} value={t.label}>{t.label} ({t.code})</option>)}
          </select>
          <select value={statusFilter} onChange={e => resetPage(setStatusFilter)(e.target.value)} className="k-field" aria-label="Shopify status">
            <option value="">Shopify status — all</option>
            <option value="ACTIVE">Active</option>
            <option value="DRAFT">Draft</option>
            <option value="ARCHIVED">Archived</option>
          </select>
          <select value={discFilter} onChange={e => resetPage(setDiscFilter)(e.target.value as '' | 'yes' | 'no')} className="k-field" aria-label="Discontinued">
            <option value="">Discontinued — all</option>
            <option value="yes">Discontinued only</option>
            <option value="no">Not discontinued</option>
          </select>
          <label className="inline-flex min-h-[44px] cursor-pointer select-none items-center gap-2 text-[13px] text-[var(--k-ink-3)]">
            <input type="checkbox" checked={showArchived} onChange={e => resetPage(setShowArchived)(e.target.checked)} className="h-4 w-4 accent-[#D9B113]" />
            Show archived / inactive
          </label>
        </div>
      )}

      {view === 'kanban' ? (
        /* ── Kanban board — one card per product code; the board scrolls sideways inside itself ── */
        <div className="-mx-1 overflow-x-auto px-1 pb-2">
          <div className="flex items-start gap-3">
            {kanbanColumns.map((col, i) => {
              const accent = col.label === 'Unmapped' ? '#B25A2B' : COLUMN_COLORS[i % COLUMN_COLORS.length]
              return (
                <section key={col.label} className="mh-col" style={{ '--c': accent } as CSSProperties} aria-label={col.label}>
                  <h2 className="m-0 mb-0.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.08em]">
                    <span className="h-2 w-2 flex-none rounded-full" style={{ background: accent }} />
                    <span className="min-w-0">{col.label}</span>
                    <span className="k-count ml-auto !px-2 !py-px !text-[12px] tabular-nums">{col.items.length}</span>
                  </h2>
                  <div className="flex max-h-[62vh] flex-col gap-2.5 overflow-y-auto pr-0.5">
                    {col.items.map(f => (
                      <KCard key={f.base_sku} selected={overviewFor?.base_sku === f.base_sku} className="flex flex-none flex-col !rounded-[14px] p-3">
                        <button type="button" className="mh-open" onClick={() => setOverviewFor(f)} title="Open overview" aria-haspopup="dialog">
                          <FamilyStrip images={images[f.base_sku]} colors={f.colors} label={f.product_type || f.title || f.base_sku} />
                          <span className="flex w-full items-center gap-2"><IdChip>{f.base_sku}</IdChip><span className="ml-auto"><StatusChip status={f.status} /></span></span>
                          <span className="text-[14px] font-semibold leading-[1.3]">{f.product_type || f.title}</span>
                          <span className="text-[12px] text-[var(--k-mute)]">{f.colors} colours · {f.variants} SKUs · {priceText(f)}</span>
                          <span className="flex flex-wrap gap-1">
                            <MiniChip code={f.cat_nom} label={f.category} dim="cat" />
                            <MiniChip code={f.sub_cat_nom} label={f.sub_category} dim="sub" />
                            <MiniChip code={f.fabric_nom} label={f.fabric} dim="fabric" />
                            <MiniChip code={f.fit_nom} label={f.fit} dim="fit" />
                          </span>
                        </button>
                        {(canDiscontinue || codeVerdict(stateOf(f.base_sku)) !== 'none') && (
                          <div className="mh-dfoot">
                            <DiscontinueBadge state={stateOf(f.base_sku)} />
                            {canDiscontinue && <span className="ml-auto">{codeAction(f)}</span>}
                          </div>
                        )}
                      </KCard>
                    ))}
                    {col.items.length === 0 && <p className="px-2 py-3 text-center text-[12px] text-[var(--k-mute)]">Empty</p>}
                  </div>
                </section>
              )
            })}
            {kanbanColumns.length === 0 && (
              <div className="k-panel text-[13px] text-[var(--k-mute)]">No products match the current filters.</div>
            )}
          </div>
        </div>
      ) : (
        /* ── List view — one row per product code ── */
        <div className="k-panel overflow-x-auto !p-0">
          <table className="w-full min-w-[1200px] text-left">
            <thead>
              <tr className="border-b border-[var(--k-line-2)] bg-[var(--k-chip-bg)]">
                {['Product code', 'Product', 'Colours', 'SKUs', 'Price', 'Master category', 'Sub category', 'Fabric', 'Fit', 'Status'].map(h => (
                  <th key={h} className="k-cap whitespace-nowrap px-3 py-2.5">{h}</th>
                ))}
                {/* The actions stay in view while the wide table scrolls sideways under them. */}
                <th className="mh-sticky k-cap whitespace-nowrap bg-[var(--k-chip-bg)] px-3 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--k-line-4)]">
              {visible.map(f => (
                <tr key={f.base_sku} className="hover:bg-[var(--k-cream-4)]">
                  <td className="whitespace-nowrap px-3 py-2"><IdChip>{f.base_sku}</IdChip></td>
                  <td className="min-w-[220px] max-w-[300px] px-3 py-2 text-[13px] font-semibold">
                    <span className="flex flex-col items-start gap-1">{f.product_type || f.title}<DiscontinueBadge state={stateOf(f.base_sku)} /></span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-[12px] text-[var(--k-mute)]">
                    <span className="inline-flex items-center gap-2"><FamilyStrip variant="row" images={images[f.base_sku]} colors={f.colors} label={f.product_type || f.title || f.base_sku} />{f.colors}</span>
                  </td>
                  <td className="px-3 py-2 text-[12px] text-[var(--k-mute)]">{f.variants}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-[12px] text-[var(--k-mute)]">{priceText(f)}</td>
                  <td className="px-3 py-2"><Chip code={f.cat_nom} label={f.category} /></td>
                  <td className="px-3 py-2"><Chip code={f.sub_cat_nom} label={f.sub_category} /></td>
                  <td className="px-3 py-2"><Chip code={f.fabric_nom} label={f.fabric} /></td>
                  <td className="px-3 py-2"><Chip code={f.fit_nom} label={f.fit} /></td>
                  <td className="px-3 py-2"><StatusChip status={f.status} /></td>
                  <td className="mh-sticky px-3 py-2">
                    <span className="flex items-center gap-2">
                      <button type="button" onClick={() => setOverviewFor(f)} className="k-btn !min-h-[34px] !px-3 !text-[13px]">
                        <Eye size={13} aria-hidden /> Overview
                      </button>
                      {canDiscontinue && codeAction(f)}
                    </span>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr><td colSpan={11} className="px-3 py-6 text-center text-[12px] text-[var(--k-mute)]">No products match the current filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between gap-2">
          <button type="button" className="k-btn" onClick={() => setPage(Math.max(0, safePage - 1))} disabled={safePage === 0}>Previous</button>
          <span className="text-center text-[12px] text-[var(--k-mute)]">Showing {safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, families.length)} of {families.length}</span>
          <button type="button" className="k-btn" onClick={() => setPage(Math.min(pages - 1, safePage + 1))} disabled={safePage >= pages - 1}>Next</button>
        </div>
      )}

      {overviewFor && (
        <ProductOverview
          baseSku={overviewFor.base_sku}
          productType={overviewFor.product_type || overviewFor.title}
          items={overviewItems}
          images={images[overviewFor.base_sku]}
          colors={overviewFor.colors}
          loading={overviewLoading}
          tax={taxOf(overviewFor)}
          onClose={() => setOverviewFor(null)}
          canDiscontinue={canDiscontinue}
          onDiscontinue={setAsk}
        />
      )}

      {ask && (
        <DiscontinueDialog
          request={ask}
          onClose={() => setAsk(null)}
          onDone={states => { setWritten(prev => ({ ...prev, ...states })); setOverviewReload(n => n + 1) }}
        />
      )}
    </div>
  )
}
