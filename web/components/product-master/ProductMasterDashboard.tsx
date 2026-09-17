'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Eye, LayoutList, Search, SquareKanban, TriangleAlert } from 'lucide-react'
import type { TaxonomyRow } from '@/lib/product-taxonomy'
import type { OverviewItem, ProductMasterFamilyRow } from '@/lib/master-hub'
import { fetchFamilyOverview } from './api'
import { Drilldown, type DrillSpec } from './Drilldown'
import { ProductOverview } from './ProductOverview'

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

function Chip({ code, label }: { code: string | null; label: string | null }) {
  if (!code && !label) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#F0A732]/12 px-2 py-0.5 text-[10.5px] font-semibold text-[#B26B38]">
        <TriangleAlert size={10} aria-hidden /> unmapped
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="rounded-md bg-[#F0EAD6] px-1.5 py-0.5 text-[10.5px] font-bold text-[#8C5A2B]">{code ?? '—'}</span>
      <span className="text-[12px] text-[#2C2420]">{label ?? ''}</span>
    </span>
  )
}

function MiniChip({ code, label, dim }: { code: string | null; label: string | null; dim: string }) {
  if (!code && !label) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#F0A732]/12 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#B26B38]" title={`${dim}: unmapped`}>
        <TriangleAlert size={9} aria-hidden /> {dim}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[#F0EAD6]/70 px-1.5 py-0.5 text-[9.5px] font-bold text-[#8C5A2B]" title={`${dim}: ${label ?? ''}`}>
      {code}
    </span>
  )
}

function StatusChip({ status }: { status: string | null }) {
  const cfg =
    status === 'ACTIVE' ? { text: 'Active', cls: 'bg-[#4CAF7D]/25 text-[#1E6B42]' }
    : status === 'DRAFT' ? { text: 'Draft', cls: 'bg-[#E05252]/20 text-[#B23B3B]' }
    : status === 'ARCHIVED' ? { text: 'Archived', cls: 'bg-[#9A9384]/15 text-[#6B5F58]' }
    : { text: 'Not in Shopify', cls: 'bg-[#9A9384]/10 text-[#9A9384]' }
  return <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ${cfg.cls}`}>{cfg.text}</span>
}

// Per-column accent palette — cycles when a dimension has more columns.
const COLUMN_COLORS = [
  '#3B6FD4', '#4CAF7D', '#7B4FBF', '#B26B38', '#0E9AA7',
  '#D4589A', '#5B8C5A', '#C0392B', '#8C5A2B', '#4A6FA5',
]

const priceText = (f: Family) => {
  if (f.priceMin == null) return '—'
  return f.priceMin === f.priceMax ? `₹${f.priceMin}` : `₹${f.priceMin}–${f.priceMax}`
}

const selectCls =
  'rounded-[8px] border border-[#E7E2D2] bg-white px-2 py-1.5 text-[12px] text-[#2C2420] focus:outline-none focus:border-[#C9A882]'

export function ProductMasterDashboard({ families: familyRows, taxonomy }: ProductMasterDashboardProps) {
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
  const [drill, setDrill] = useState<DrillSpec | null>(null)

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
      if (needle && !row.search_text.includes(needle)) return false
      return true
    })
  }, [eligibleRows, q, master, sub, fabric, fit, statusFilter])

  const filteredCodes = useMemo(() => new Set(filteredRows.map(row => row.base_sku)), [filteredRows])
  const families = useMemo(
    () => allFamilies.filter(family => filteredCodes.has(family.base_sku)),
    [allFamilies, filteredCodes],
  )

  // Coverage over the working set (Active + Draft, is_active) — archived and
  // plus-size-split noise excluded.
  const stats = useMemo(() => ({
    families: familyRows.filter(row => row.is_working).length,
    variants: familyRows.reduce((sum, row) => sum + row.working_variants, 0),
    sub: familyRows.reduce((sum, row) => sum + row.working_sub_mapped, 0),
    fabric: familyRows.reduce((sum, row) => sum + row.working_fabric_mapped, 0),
    fit: familyRows.reduce((sum, row) => sum + row.working_fit_mapped, 0),
  }), [familyRows])

  useEffect(() => {
    if (!overviewFor) return
    let cancelled = false
    setOverviewItems([])
    setOverviewLoading(true)
    fetchFamilyOverview(overviewFor.base_sku, !overviewFor.is_working)
      .then(items => { if (!cancelled) setOverviewItems(items) })
      .catch(() => { if (!cancelled) setOverviewItems([]) })
      .finally(() => { if (!cancelled) setOverviewLoading(false) })
    return () => { cancelled = true }
  }, [overviewFor])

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

  const pct = (n: number) => (stats.variants ? Math.round((n / stats.variants) * 100) : 0)
  const workingRows = useMemo(() => familyRows.filter(row => row.is_working), [familyRows])
  const openCoverage = (
    title: string,
    mappedKey?: 'working_sub_mapped' | 'working_fabric_mapped' | 'working_fit_mapped',
  ) => setDrill({
    title,
    note: mappedKey
      ? 'Family-level contributors. Card percentage uses mapped variants divided by working variants.'
      : 'Active and draft product families contributing to this KPI.',
    columns: [
      { key: 'product_code', label: 'Product Code', width: 140 },
      { key: 'product', label: 'Product', width: 260 },
      { key: 'status', label: 'Status', width: 110, filterable: true },
      { key: 'variants', label: 'Working Variants', width: 150, align: 'right' },
      ...(mappedKey ? [
        { key: 'mapped', label: 'Mapped Variants', width: 145, align: 'right' as const },
        { key: 'coverage', label: 'Coverage', width: 110, align: 'right' as const },
      ] : []),
    ],
    rows: workingRows.map(row => ({
      product_code: row.base_sku,
      product: row.title ?? row.product_type ?? '—',
      status: row.status ?? '—',
      variants: row.working_variants,
      ...(mappedKey ? {
        mapped: row[mappedKey],
        coverage: row.working_variants ? `${Math.round((row[mappedKey] / row.working_variants) * 100)}%` : '—',
      } : {}),
    })),
  })
  const resetPage = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  const toggleBtn = (mode: ViewMode, icon: ReactNode, label: string) => (
    <button
      type="button"
      onClick={() => switchView(mode)}
      aria-pressed={view === mode}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
        view === mode
          ? 'bg-white text-[#161513] shadow-sm border border-[#E7E2D2]'
          : 'text-[#9A9384] hover:text-[#6B5F58]'
      }`}
    >
      {icon} {label}
    </button>
  )

  return (
    <div className="flex flex-col gap-3">
      {/* Coverage chips — Active + Draft working set */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {[
          { label: 'Product codes', value: String(stats.families), sub: 'active + draft', open: () => openCoverage('Product Codes') },
          { label: 'Variants', value: String(stats.variants), sub: 'active + draft SKUs', open: () => openCoverage('Variants') },
          { label: 'Sub category', value: `${pct(stats.sub)}%`, sub: `${stats.sub} mapped`, open: () => openCoverage('Sub-category Coverage', 'working_sub_mapped') },
          { label: 'Fabric', value: `${pct(stats.fabric)}%`, sub: `${stats.fabric} mapped`, open: () => openCoverage('Fabric Coverage', 'working_fabric_mapped') },
          { label: 'Fit', value: `${pct(stats.fit)}%`, sub: `${stats.fit} mapped`, open: () => openCoverage('Fit Coverage', 'working_fit_mapped') },
        ].map(c => (
          <button key={c.label} type="button" onClick={c.open} className="rounded-[12px] border border-[#E7E2D2] bg-white px-3 py-2.5 text-left transition hover:border-[#C9A882] hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C61E]">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#9A9384]">{c.label}</p>
            <p className="text-[18px] font-semibold text-[#161513] leading-tight">{c.value}</p>
            <p className="text-[10.5px] text-[#9A9384]">{c.sub}</p>
          </button>
        ))}
      </div>

      {/* Filter bar */}
      <div className="hscroll flex flex-wrap items-center gap-2 rounded-[12px] border border-[#E7E2D2] bg-white px-3 py-2.5">
        <div className="inline-flex items-center gap-1 rounded-full border border-[#E7E2D2] bg-[#FBFAF6] p-0.5" role="group" aria-label="Board view">
          {toggleBtn('list', <LayoutList size={12} aria-hidden />, 'List')}
          {toggleBtn('kanban', <SquareKanban size={12} aria-hidden />, 'Kanban')}
        </div>
        {view === 'kanban' && (
          <select value={groupBy} onChange={e => setGroupBy(e.target.value as GroupBy)} className={selectCls} aria-label="Group kanban by">
            {(Object.keys(GROUP_LABELS) as GroupBy[]).map(k => (
              <option key={k} value={k}>Group: {GROUP_LABELS[k]}</option>
            ))}
          </select>
        )}
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9A9384]" aria-hidden />
          <input
            value={q}
            onChange={e => { setQ(e.target.value); setPage(0) }}
            placeholder="Search code / SKU / title / color"
            className="w-[220px] rounded-[8px] border border-[#E7E2D2] bg-white pl-7 pr-2 py-1.5 text-[12px] text-[#2C2420] placeholder:text-[#B8AEA0] focus:outline-none focus:border-[#C9A882]"
          />
        </div>
        <select value={master} onChange={e => resetPage(setMaster)(e.target.value)} className={selectCls} aria-label="Master category">
          <option value="">Master category — all</option>
          {masterOptions.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={sub} onChange={e => resetPage(setSub)(e.target.value)} className={selectCls} aria-label="Sub category">
          <option value="">Sub category — all</option>
          {subOptions.map(t => <option key={t.row_id} value={t.label}>{t.label} ({t.code})</option>)}
        </select>
        <select value={fabric} onChange={e => resetPage(setFabric)(e.target.value)} className={selectCls} aria-label="Fabric">
          <option value="">Fabric — all</option>
          {fabricOptions.map(t => <option key={t.row_id} value={t.label}>{t.label} ({t.code})</option>)}
        </select>
        <select value={fit} onChange={e => resetPage(setFit)(e.target.value)} className={selectCls} aria-label="Fit">
          <option value="">Fit — all</option>
          {fitOptions.map(t => <option key={t.row_id} value={t.label}>{t.label} ({t.code})</option>)}
        </select>
        <select value={statusFilter} onChange={e => resetPage(setStatusFilter)(e.target.value)} className={selectCls} aria-label="Shopify status">
          <option value="">Shopify status — all</option>
          <option value="ACTIVE">Active</option>
          <option value="DRAFT">Draft</option>
          <option value="ARCHIVED">Archived</option>
        </select>
        <label className="inline-flex items-center gap-1.5 text-[12px] text-[#6B5F58] cursor-pointer select-none">
          <input type="checkbox" checked={showArchived} onChange={e => resetPage(setShowArchived)(e.target.checked)} className="h-3.5 w-3.5 rounded border-[#C9C2AE] accent-[#F0A732]" />
          Show archived / inactive
        </label>
        <span className="ml-auto text-[11.5px] text-[#9A9384]">{families.length} product codes</span>
      </div>

      {view === 'kanban' ? (
        /* ── Kanban board — one card per product code ── */
        <div className="overflow-x-auto pb-2">
          <div className="flex items-start gap-3 min-w-max">
            {kanbanColumns.map((col, i) => {
              const accent = col.label === 'Unmapped' ? '#F0A732' : COLUMN_COLORS[i % COLUMN_COLORS.length]
              return (
              <div
                key={col.label}
                className="w-[280px] shrink-0 rounded-[12px] border"
                style={{ borderColor: `${accent}55`, background: `${accent}0A` }}
              >
                <div
                  className="flex items-center justify-between rounded-t-[12px] border-b px-3 py-2"
                  style={{ borderColor: `${accent}40`, background: `${accent}1F` }}
                >
                  <p className="text-[11px] font-bold uppercase tracking-[0.06em]" style={{ color: accent }}>
                    {col.label}
                  </p>
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white"
                    style={{ background: accent }}
                  >{col.items.length}</span>
                </div>
                <div className="flex flex-col gap-2 p-2 max-h-[62vh] overflow-y-auto">
                  {col.items.map(f => (
                    <div key={f.base_sku} className="rounded-[10px] border border-[#E7E2D2] bg-white p-2.5 shadow-[0_1px_3px_rgba(180,150,120,0.08)]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-bold text-[#161513]">{f.base_sku}</span>
                        <StatusChip status={f.status} />
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#6B5F58] leading-snug line-clamp-2">{f.product_type || f.title}</p>
                      <p className="mt-0.5 text-[10px] text-[#9A9384]">{f.colors} colors · {f.variants} SKUs · {priceText(f)}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        <MiniChip code={f.cat_nom} label={f.category} dim="master" />
                        <MiniChip code={f.sub_cat_nom} label={f.sub_category} dim="sub" />
                        <MiniChip code={f.fabric_nom} label={f.fabric} dim="fabric" />
                        <MiniChip code={f.fit_nom} label={f.fit} dim="fit" />
                      </div>
                      <button
                        type="button"
                        onClick={() => setOverviewFor(f)}
                        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-[#E7E2D2] bg-[#FBFAF6] px-2 py-1.5 text-[11.5px] font-semibold text-[#6B5F58] hover:bg-white hover:border-[#C9A882]/60 transition-colors"
                      >
                        <Eye size={13} aria-hidden /> Overview
                      </button>
                    </div>
                  ))}
                  {col.items.length === 0 && (
                    <p className="px-2 py-3 text-center text-[11px] text-[#9A9384]">Empty</p>
                  )}
                </div>
              </div>
              )
            })}
            {kanbanColumns.length === 0 && (
              <div className="rounded-[12px] border border-[#E7E2D2] bg-white px-4 py-6 text-[12px] text-[#9A9384]">
                No products match the current filters.
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ── List view — one row per product code ── */
        <div className="rounded-[12px] border border-[#E7E2D2] bg-white overflow-x-auto">
          <table className="w-full min-w-[1080px] text-left">
            <thead>
              <tr className="border-b border-[#F1ECDE] bg-[#FBFAF6]">
                {['Product code', 'Product', 'Colors', 'SKUs', 'Price', 'Master category', 'Sub category', 'Fabric', 'Fit', 'Status', 'Overview'].map(h => (
                  <th key={h} className="px-3 py-2 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#9A9384] whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5F1E6]">
              {visible.map(f => (
                <tr key={f.base_sku} className="hover:bg-[#FDFBF7]">
                  <td className="px-3 py-2 text-[12.5px] font-bold text-[#161513] whitespace-nowrap">{f.base_sku}</td>
                  <td className="px-3 py-2 text-[12px] text-[#2C2420] max-w-[280px] truncate" title={f.title}>{f.product_type || f.title}</td>
                  <td className="px-3 py-2 text-[12px] text-[#6B5F58]">{f.colors}</td>
                  <td className="px-3 py-2 text-[12px] text-[#6B5F58]">{f.variants}</td>
                  <td className="px-3 py-2 text-[12px] text-[#6B5F58] whitespace-nowrap">{priceText(f)}</td>
                  <td className="px-3 py-2"><Chip code={f.cat_nom} label={f.category} /></td>
                  <td className="px-3 py-2"><Chip code={f.sub_cat_nom} label={f.sub_category} /></td>
                  <td className="px-3 py-2"><Chip code={f.fabric_nom} label={f.fabric} /></td>
                  <td className="px-3 py-2"><Chip code={f.fit_nom} label={f.fit} /></td>
                  <td className="px-3 py-2"><StatusChip status={f.status} /></td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setOverviewFor(f)}
                      className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#E7E2D2] bg-[#FBFAF6] px-2.5 py-1 text-[11.5px] font-semibold text-[#6B5F58] hover:bg-white hover:border-[#C9A882]/60 transition-colors"
                    >
                      <Eye size={12} aria-hidden /> Overview
                    </button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr><td colSpan={11} className="px-3 py-6 text-center text-[12px] text-[#9A9384]">No products match the current filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setPage(Math.max(0, safePage - 1))}
            disabled={safePage === 0}
            className="rounded-[8px] border border-[#E7E2D2] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#6B5F58] hover:bg-[#FDFBF7] disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-[11.5px] text-[#9A9384]">Showing {safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, families.length)} of {families.length}</span>
          <button
            type="button"
            onClick={() => setPage(Math.min(pages - 1, safePage + 1))}
            disabled={safePage >= pages - 1}
            className="rounded-[8px] border border-[#E7E2D2] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#6B5F58] hover:bg-[#FDFBF7] disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}

      {overviewFor && (
        <ProductOverview
          baseSku={overviewFor.base_sku}
          productType={overviewFor.product_type || overviewFor.title}
          items={overviewItems}
          loading={overviewLoading}
          onClose={() => setOverviewFor(null)}
        />
      )}
      {drill && <Drilldown spec={drill} onClose={() => setDrill(null)} />}
    </div>
  )
}
