'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Plus, RotateCcw, Wrench, AlertTriangle, Ruler, Repeat, ChevronDown, LayoutTemplate, Download, Copy } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import Skeleton from '@/components/ui/Skeleton'
import { CoverRing, IdChip, PageHero, Status } from '@/components/kit'
import { inchesToCm, orderSizes } from '@/lib/size-charts'
import { type ChartTemplate, TEMPLATES } from './model'
import { StatTiles } from './StatTiles'
import { ChartListRow } from './ChartListRow'
import { type ChartRow, type Payload, type StatusFilter, type SortKey, type Busy, type ProductChartHit, plural, ruleSummary } from './model'
import './size-charts.css'

interface Props {
  data: Payload | null
  error: string | null
  busy: Busy
  q: string
  statusFilter: StatusFilter
  sort: SortKey
  rows: ChartRow[]
  selected: Set<string>
  viewingId: string | null
  onSearch: (q: string) => void
  onFilter: (f: StatusFilter) => void
  onSort: (s: SortKey) => void
  onToggle: (id: string) => void
  onSelectAll: () => void
  onClearSelection: () => void
  onOpen: (c?: ChartRow) => void
  onView: (c: ChartRow) => void
  onDuplicate: (c: ChartRow) => void
  onDelete: (id: string) => void
  onBulkDelete: () => void
  onBulkUnpublish: () => void
  onDrift: () => void
  onRefresh: () => void
  onReapply: () => void
  onUncovered: () => void
  onNewFromTemplate: (t: ChartTemplate) => void
  onForget: (id: string) => void
  onBulkApply: () => void
  onExport: () => void
  /** Products matching the search box — the list itself only searches charts. */
  productHits: ProductChartHit[]
  onOpenChartId: (id: string) => void
}

/** "New chart" with a template picker hanging off it: blank, or one of the size runs we use. */
function NewChartMenu({ onBlank, onTemplate }: { onBlank: () => void; onTemplate: (t: ChartTemplate) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off)
  }, [open])
  return (
    <div ref={ref} className="relative flex">
      <button type="button" className="k-btn k-btn--y !rounded-r-none" onClick={onBlank}><Plus className="h-4 w-4" /> New chart</button>
      <button type="button" className="k-btn k-btn--y !rounded-l-none !border-l-black/15 !px-2.5" onClick={() => setOpen(v => !v)} aria-haspopup="menu" aria-expanded={open} aria-label="New chart from a template"><ChevronDown className="h-4 w-4" /></button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-30 mt-1 w-64 overflow-hidden rounded-[14px] border border-[var(--k-line)] bg-[var(--k-paper)] py-1 shadow-[var(--shadow-lg)]">
          <p className="k-cap px-3 py-1.5">Start from a template</p>
          {TEMPLATES.map(t => (
            <button key={t.id} type="button" role="menuitem" onClick={() => { setOpen(false); onTemplate(t) }}
              className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-[var(--k-hover)]">
              <LayoutTemplate className="mt-0.5 h-4 w-4 shrink-0 text-[var(--k-mute)]" />
              <span className="min-w-0"><span className="block text-[13px] font-bold text-[var(--k-ink)]">{t.label}</span><span className="block text-[11.5px] text-[var(--k-mute)]">{t.sizes.split(',').length} sizes · {t.hint}</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** One size as a row card — the popup's measurements read across, not as a spreadsheet. */
function SizeRows({ chart, unit = 'IN', limit, cols, rise }: { chart: ChartRow; unit?: 'IN' | 'CM'; limit?: number; cols?: number; rise?: boolean }) {
  const sizes = orderSizes(chart.sizes).slice(0, limit)
  const heads = chart.headers.slice(0, cols)
  return (
    <div className="flex flex-col gap-1.5">
      {sizes.map((sz, i) => (
        <div key={sz} className={rise ? 'sc-card k-rise' : 'sc-card'} style={{ gridTemplateColumns: `40px repeat(${heads.length}, minmax(0, 1fr))`, ...(rise ? { animationDelay: `${300 + i * 120}ms` } : null) }}>
          <span className="sc-size">{sz}</span>
          {heads.map(h => {
            const v = chart.table?.rows?.[sz]?.[h] ?? ''
            return (
              <span key={h} className="sc-m">
                <span className="sc-ml" title={h}>{h}</span>
                <span className="sc-mv">{(unit === 'CM' && v ? inchesToCm(v) : v) || '—'}</span>
              </span>
            )
          })}
        </div>
      ))}
    </div>
  )
}

/** The side panel: whichever chart the pointer (or keyboard focus) is on, as shoppers see it. */
function ChartOverview({ chart, viewing, onView, onOpen }: { chart: ChartRow; viewing: boolean; onView: () => void; onOpen: () => void }) {
  const [unit, setUnit] = useState<'IN' | 'CM'>('IN')
  const hasProducts = chart.products > 0 || chart.productsDraft > 0
  const hasTable = chart.sizes.length > 0 && chart.headers.length > 0
  return (
    <aside className="sc-aside k-panel overflow-hidden !p-0" aria-label="Chart overview">
      <div className="border-b border-[var(--k-line-2)] bg-[radial-gradient(120%_140%_at_0%_0%,var(--k-cream),var(--k-hero-end)_70%)] px-[18px] pb-3 pt-4">
        <span className="flex items-center gap-2">
          <span className="k-cap">Chart overview</span>
          <span className="ml-auto">
            {chart.deleted ? <Status tone="bad">Deleted</Status> : chart.hasDraft ? <Status tone="warn">Draft changes</Status> : <Status tone="ok">Published</Status>}
          </span>
        </span>
        <h2 className="k-pt !mt-1.5 !text-[20px]">{chart.name || 'Unnamed chart'}</h2>
        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-[var(--k-mute)]">
          {plural(chart.products, 'product')}{chart.productsDraft > 0 && ` +${chart.productsDraft} draft`} · <IdChip title="Chart id">{chart.id}</IdChip>
        </span>
        {chart.rules.length > 0 && <span className="mt-1.5 block text-[12px] text-[var(--k-ink-3)]">{chart.rules.slice(0, 3).map(ruleSummary).join(' · ')}{chart.rules.length > 3 && ` +${chart.rules.length - 3}`}</span>}
      </div>
      <div className="flex flex-col gap-3 px-[18px] py-3.5">
        <div className="flex items-center gap-2">
          <span className="k-cap">Size chart popup</span>
          <span className="ml-auto inline-flex rounded-[9px] bg-[var(--k-track)] p-[3px]" role="group" aria-label="Unit">
            {(['IN', 'CM'] as const).map(u => (
              <button key={u} type="button" onClick={() => setUnit(u)} aria-pressed={unit === u}
                className={`rounded-[7px] px-2.5 py-1 text-[11.5px] font-extrabold ${unit === u ? 'bg-[var(--k-inv)] text-[var(--k-inv-fg)]' : 'text-[var(--k-mute)]'}`}>
                {u === 'IN' ? 'INCH' : 'CM'}
              </button>
            ))}
          </span>
        </div>
        {hasTable
          ? <div className="max-h-[52vh] overflow-y-auto pr-0.5"><SizeRows chart={chart} unit={unit} /></div>
          : <p className="rounded-[14px] border border-dashed border-[var(--k-hero-line)] p-[18px] text-center text-[13px] text-[var(--k-mute)]">No measurements yet — open the chart to add them.</p>}
        {chart.note && <p className="text-[11.5px] font-bold text-[var(--k-rust)]">{chart.note}</p>}
        <div className="flex gap-2">
          <button type="button" className="k-btn flex-1" disabled={!hasProducts || viewing} onClick={onView}>{viewing ? <Spinner size={14} /> : null} Assigned products</button>
          <button type="button" className="k-btn k-btn--y flex-1" onClick={onOpen}>{chart.deleted ? 'Restore chart' : 'Edit chart'}</button>
        </div>
      </div>
    </aside>
  )
}

export function ChartListView(p: Props) {
  const { data } = p
  const counts = data ? {
    all: data.charts.length,
    draft: data.charts.filter(c => !c.deleted && c.hasDraft).length,
    assigned: data.charts.filter(c => !c.deleted && (c.products > 0 || c.productsDraft > 0)).length,
    unassigned: data.charts.filter(c => !c.deleted && !c.products && !c.productsDraft).length,
    deleted: data.charts.filter(c => !!c.deleted).length,
  } : null
  const tabs: { id: StatusFilter; label: string }[] = [
    { id: 'all', label: 'All charts' }, { id: 'draft', label: 'Drafts' }, { id: 'assigned', label: 'Assigned' }, { id: 'unassigned', label: 'Unassigned' }, { id: 'deleted', label: 'Deleted' },
  ]

  const [peekId, setPeekId] = useState<string | null>(null)
  const peek = p.rows.find(c => c.id === peekId) ?? p.rows[0]

  // Hero sample: the live chart on the most products, so the art is what most shoppers open.
  const heroChart = useMemo(() => data?.charts
    .filter(c => !c.deleted && c.sizes.length && c.headers.length)
    .sort((a, b) => b.products - a.products)[0], [data])
  const assigned = data ? data.productsTotal - data.productsUnassigned : 0

  return (
    <div className="flex flex-col gap-6">
      <PageHero
        glyph="ruler"
        kicker="Catalog · Size charts"
        title="Size charts"
        count={data?.charts.length}
        text={<>Measurement guides, the rules that assign them, and the popup shoppers see. {data ? <>Publishing to <b>{data.theme}</b>.</> : 'Loading charts…'}</>}
        actions={<>
          <NewChartMenu onBlank={() => p.onOpen()} onTemplate={p.onNewFromTemplate} />
          <button type="button" className="k-btn" onClick={p.onDrift} disabled={!data || !!p.busy}>
            {p.busy === 'drift' ? <Spinner size={16} /> : <Wrench className="h-4 w-4" />} Check drift
          </button>
          <button type="button" className="k-btn" onClick={p.onReapply} disabled={!data || !!p.busy} title="Run every chart's conditions now instead of waiting for tonight">
            {p.busy === 'apply' ? <Spinner size={16} /> : <Repeat className="h-4 w-4" />} Re-apply rules
          </button>
          <button type="button" className="k-btn" onClick={p.onExport} disabled={!data} title="Every chart as one CSV — backup, or the shape vendors send back">
            <Download className="h-4 w-4" /> Export
          </button>
          <button type="button" className="k-btn" onClick={p.onRefresh} disabled={!data}>
            <RotateCcw className="h-4 w-4" /> Refresh
          </button>
        </>}
        art={data && (
          <div className="sc-art">
            <CoverRing value={data.productsTotal ? (assigned / data.productsTotal) * 100 : 0} label="Products covered" sub={`${assigned} of ${data.productsTotal}`} size={128} />
            {heroChart && (
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <span className="k-cap">As shoppers see it · {heroChart.name || heroChart.id}</span>
                <SizeRows chart={heroChart} limit={3} cols={3} rise />
              </div>
            )}
          </div>
        )}
      />

      {data
        ? <StatTiles data={data} onFilter={p.onFilter} onUncovered={p.onUncovered} />
        : !p.error && (
          <div className="k-panel grid grid-cols-2 gap-px overflow-hidden !p-0 sm:grid-cols-4">
            {[0, 1, 2, 3].map(i => <div key={i} className="space-y-2 p-4 sm:p-5"><Skeleton width="60%" height="12px" /><Skeleton width="40%" height="28px" /><Skeleton width="80%" height="10px" /></div>)}
          </div>
        )}

      {data && data.dangling.length > 0 && (
        <div className="flex gap-3 rounded-[14px] border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3.5 text-[13px] text-[var(--warning-text)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>{plural(data.dangling.length, 'chart id')} used by products but missing from the theme file.</strong>{' '}
            Those product pages fall back to the Kiwi app: {data.dangling.map(d => `${d.id} (${d.products})`).join(', ')}
          </div>
        </div>
      )}

      <label className="k-search">
        <Search className="h-4 w-4 flex-none" />
        <input type="search" aria-label="Search size charts" value={p.q} onChange={e => p.onSearch(e.target.value)} placeholder="Search name, measurement or condition…" />
      </label>

      <nav className="k-tabs" aria-label="Chart filters">
        {tabs.map(t => (
          <button key={t.id} type="button" className={p.statusFilter === t.id ? 'k-tab on' : 'k-tab'} aria-pressed={p.statusFilter === t.id} onClick={() => p.onFilter(t.id)}>
            {t.label}{counts && <span className="tabular-nums opacity-60">{counts[t.id]}</span>}
          </button>
        ))}
      </nav>

      {p.error && <EmptyState icon={<AlertTriangle className="h-6 w-6 text-[var(--error-text)]" />} title="Could not load charts" hint={p.error}
        action={<Button variant="secondary" onClick={p.onRefresh}>Try again</Button>} />}

      {!data && !p.error && (
        <div className="k-panel divide-y divide-[var(--k-line-4)] overflow-hidden !p-0">
          {[0, 1, 2, 3, 4].map(i => (
            <div key={i} className="flex items-center gap-4 px-4 py-4">
              <Skeleton width="18px" height="18px" borderRadius="4px" />
              <div className="flex-1 space-y-2"><Skeleton width="38%" height="14px" /><Skeleton width="60%" height="11px" /></div>
              <Skeleton width="120px" height="32px" />
            </div>
          ))}
        </div>
      )}

      {data && (
        <div className="flex flex-wrap items-start gap-[18px]">
          <section className="k-panel min-w-0 flex-[999_1_460px] overflow-hidden !p-0" aria-label="Size charts">
            {/* Header row swaps to a bulk bar in place when something is selected. */}
            {p.selected.size > 0 ? (
              <div className="flex flex-wrap items-center gap-2 bg-[var(--k-cream-3)] px-3 py-2 sm:px-4">
                <Checkbox aria-label="Clear chart selection" checked onChange={p.onClearSelection} />
                <span className="text-[13px] font-bold">{p.selected.size} selected</span>
                <span className="mx-1 h-4 w-px bg-[var(--k-line)]" />
                <button type="button" className="k-btn !min-h-9 !text-[12.5px]" onClick={p.onBulkApply} disabled={!!p.busy}><Copy className="h-3.5 w-3.5" /> Apply rules</button>
                <button type="button" className="k-btn !min-h-9 !text-[12.5px]" onClick={p.onBulkUnpublish} disabled={!!p.busy}>Unpublish</button>
                <button type="button" className="k-btn !min-h-9 !border-[var(--error-mid)] !text-[12.5px] !text-[var(--error-text)]" onClick={p.onBulkDelete} disabled={!!p.busy}>Delete</button>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 bg-[var(--k-chip-bg)] px-3 py-2 sm:px-4">
                <Checkbox aria-label="Select all visible charts" checked={false} onChange={p.onSelectAll} />
                <span className="k-cap">{plural(p.rows.length, 'chart')}</span>
                <select aria-label="Sort size charts" value={p.sort} onChange={e => p.onSort(e.target.value as SortKey)}
                  className="ml-auto min-h-9 rounded-[10px] border border-[var(--k-line)] bg-[var(--k-paper)] px-2.5 text-[12.5px] text-[var(--k-ink-3)]">
                  <option value="updated">Newest update</option>
                  <option value="products">Most products</option>
                  <option value="name">Name A–Z</option>
                </select>
              </div>
            )}

            {p.productHits.length > 0 && (
              <div className="border-t border-[var(--k-line-4)] bg-[var(--k-cream-4)] px-3 py-2.5 sm:px-4">
                <p className="k-cap mb-1.5">Products matching “{p.q}”</p>
                <div className="flex flex-wrap gap-1.5">
                  {p.productHits.map(h => {
                    const chart = h.chartId ? data?.charts.find(c => c.id === h.chartId) : undefined
                    return (
                      <button key={h.id} type="button" disabled={!chart} onClick={() => chart && p.onOpenChartId(chart.id)}
                        className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--k-line)] bg-[var(--k-paper)] py-0.5 pl-0.5 pr-2 text-left text-[12px] text-[var(--k-ink)] disabled:opacity-60">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {h.image ? <img src={h.image} alt="" className="h-8 w-6 rounded bg-white object-contain" /> : <span className="h-8 w-6 rounded bg-[var(--k-track)]" />}
                        <span className="max-w-[16rem]">{h.title}</span>
                        <span className={chart ? 'font-bold text-[var(--k-brown)]' : 'text-[var(--k-mute)]'}>
                          {chart ? `→ ${chart.name || chart.id}` : '→ no chart'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {p.rows.map(c => (
              <ChartListRow key={c.id} chart={c} overlaps={data?.overlaps?.[c.id]}
                selected={p.selected.has(c.id)} viewing={p.viewingId === c.id} busy={!!p.busy}
                peeked={peek?.id === c.id} onPeek={() => setPeekId(c.id)}
                onToggle={() => p.onToggle(c.id)} onOpen={() => p.onOpen(c)} onView={() => p.onView(c)}
                onDuplicate={() => p.onDuplicate(c)} onDelete={() => p.onDelete(c.id)} onForget={() => p.onForget(c.id)} />
            ))}

            {p.rows.length === 0 && (
              <EmptyState icon={<Ruler className="h-6 w-6 text-[var(--k-brown)]" />}
                title={p.q || p.statusFilter !== 'all' ? 'No charts match' : 'No size charts yet'}
                hint={p.q || p.statusFilter !== 'all' ? 'Try a different search or status.' : 'Create the first one and assign it to a tag, a collection or a product.'}
                action={p.q || p.statusFilter !== 'all'
                  ? <Button variant="secondary" onClick={() => { p.onSearch(''); p.onFilter('all') }}>Clear filters</Button>
                  : <Button onClick={() => p.onOpen()}><Plus className="h-4 w-4" /> New chart</Button>} />
            )}
          </section>

          {peek && <ChartOverview key={peek.id} chart={peek} viewing={p.viewingId === peek.id} onView={() => p.onView(peek)} onOpen={() => p.onOpen(peek)} />}
        </div>
      )}
    </div>
  )
}
