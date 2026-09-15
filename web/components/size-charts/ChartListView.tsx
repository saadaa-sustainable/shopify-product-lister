'use client'

import { useEffect, useRef, useState } from 'react'
import { Search, Plus, RotateCcw, Wrench, AlertTriangle, Ruler, Repeat, ChevronDown, LayoutTemplate, Download, Copy } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Spinner } from '@/components/ui/Spinner'
import { Tabs } from '@/components/ui/Tabs'
import { EmptyState } from '@/components/ui/EmptyState'
import Skeleton from '@/components/ui/Skeleton'
import { type ChartTemplate, TEMPLATES } from './model'
import { StatTiles } from './StatTiles'
import { ChartListRow } from './ChartListRow'
import { type ChartRow, type Payload, type StatusFilter, type SortKey, type Busy, type ProductChartHit, CARD, FIELD, TOOLBTN, plural } from './model'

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
    <div ref={ref} className="relative flex flex-1 sm:flex-none">
      <Button size="sm" className={TOOLBTN + ' flex-1 rounded-r-none sm:flex-none'} onClick={onBlank}><Plus className="h-4 w-4" /> New chart</Button>
      <Button size="sm" className={TOOLBTN + ' rounded-l-none border-l border-black/15 px-2'} onClick={() => setOpen(v => !v)} aria-haspopup="menu" aria-expanded={open} aria-label="New chart from a template"><ChevronDown className="h-4 w-4" /></Button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-64 overflow-hidden rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] py-1 shadow-[var(--shadow-lg)]">
          <p className="px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-tertiary)]">Start from a template</p>
          {TEMPLATES.map(t => (
            <button key={t.id} type="button" role="menuitem" onClick={() => { setOpen(false); onTemplate(t) }}
              className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-[var(--bg-page-alt)]">
              <LayoutTemplate className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
              <span className="min-w-0"><span className="block text-[13px] font-semibold text-[var(--text-primary)]">{t.label}</span><span className="block text-[11.5px] text-[var(--text-tertiary)]">{t.sizes.split(',').length} sizes · {t.hint}</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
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
  const tab = (id: StatusFilter, label: string, short = label) => ({
    id,
    label: <><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span>{counts && <span className="ml-1.5 tabular-nums opacity-60">{counts[id]}</span>}</>,
  })

  return (
    <div className="mx-auto max-w-[1480px] space-y-4 px-3 py-3 sm:px-4 sm:py-4 lg:px-6">

      {/* Toolbar: the page's one primary action on the right, maintenance actions beside it. */}
      <header className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-[13px] text-[var(--text-secondary)]">
          {data ? <>Publishing to <span className="font-medium text-[var(--text-primary)]">{data.theme}</span></> : 'Loading charts…'}
        </p>
        <div className="flex w-full items-center gap-1.5 sm:w-auto sm:gap-2">
          <Button size="sm" variant="secondary" className={TOOLBTN + ' flex-1 sm:flex-none'} onClick={p.onDrift} disabled={!data || !!p.busy}>
            {p.busy === 'drift' ? <Spinner /> : <Wrench className="h-4 w-4" />} <span><span className="hidden sm:inline">Check </span>drift</span>
          </Button>
          <Button size="sm" variant="secondary" className={TOOLBTN + ' flex-1 sm:flex-none'} onClick={p.onExport} disabled={!data} title="Every chart as one CSV — backup, or the shape vendors send back">
            <Download className="h-4 w-4" /> <span className="hidden sm:inline">Export</span>
          </Button>
          <Button size="sm" variant="secondary" className={TOOLBTN + ' flex-1 sm:flex-none'} onClick={p.onRefresh} disabled={!data}>
            <RotateCcw className="h-4 w-4" /> Refresh
          </Button>
          <Button size="sm" variant="secondary" className={TOOLBTN + ' flex-1 sm:flex-none'} onClick={p.onReapply} disabled={!data || !!p.busy} title="Run every chart's conditions now instead of waiting for tonight">
            {p.busy === 'apply' ? <Spinner /> : <Repeat className="h-4 w-4" />} <span><span className="hidden sm:inline">Re-apply </span>rules</span>
          </Button>
          <NewChartMenu onBlank={() => p.onOpen()} onTemplate={p.onNewFromTemplate} />
        </div>
      </header>

      {data
        ? <StatTiles data={data} onFilter={p.onFilter} onUncovered={p.onUncovered} />
        : !p.error && (
          <div className={`${CARD} grid grid-cols-2 gap-px overflow-hidden sm:grid-cols-4`}>
            {[0, 1, 2, 3].map(i => <div key={i} className="space-y-2 p-4 sm:p-5"><Skeleton width="60%" height="12px" /><Skeleton width="40%" height="28px" /><Skeleton width="80%" height="10px" /></div>)}
          </div>
        )}

      {data && data.dangling.length > 0 && (
        <div className="flex gap-3 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3.5 text-[13px] text-[var(--warning-text)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>{plural(data.dangling.length, 'chart id')} used by products but missing from the theme file.</strong>{' '}
            Those product pages fall back to the Kiwi app: {data.dangling.map(d => `${d.id} (${d.products})`).join(', ')}
          </div>
        </div>
      )}

      {/* Search + status + sort on one line from sm up; the tabs scroll sideways on a phone. */}
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <div className="relative w-full sm:max-w-xs sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" />
          <input aria-label="Search size charts" value={p.q} onChange={e => p.onSearch(e.target.value)}
            placeholder="Search name, measurement or condition…" className={FIELD + ' py-2 pl-9'} />
        </div>
        <div className="max-w-full overflow-x-auto">
          <Tabs compact active={p.statusFilter} onChange={p.onFilter} tabs={[
            tab('all', 'All charts', 'All'), tab('draft', 'Drafts'), tab('assigned', 'Assigned'), tab('unassigned', 'Unassigned'), tab('deleted', 'Deleted'),
          ]} />
        </div>
        <select aria-label="Sort size charts" value={p.sort} onChange={e => p.onSort(e.target.value as SortKey)}
          className="ml-auto rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-2.5 py-2 text-[13px] text-[var(--text-secondary)]">
          <option value="updated">Newest update</option>
          <option value="products">Most products</option>
          <option value="name">Name A–Z</option>
        </select>
      </div>

      {p.error && <EmptyState icon={<AlertTriangle className="h-6 w-6 text-[var(--error-text)]" />} title="Could not load charts" hint={p.error}
        action={<Button variant="secondary" onClick={p.onRefresh}>Try again</Button>} />}

      {!data && !p.error && (
        <div className={`${CARD} divide-y divide-[var(--border-soft)] overflow-hidden`}>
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
        <div className={`${CARD} overflow-hidden`}>
          {/* Header row swaps to a bulk bar in place when something is selected. */}
          {p.selected.size > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-soft)] bg-[var(--brand-tint)] px-3 py-2 sm:px-4">
              <Checkbox aria-label="Clear chart selection" checked onChange={p.onClearSelection} />
              <span className="text-[13px] font-semibold">{p.selected.size} selected</span>
              <span className="mx-1 h-4 w-px bg-[var(--border-mid)]" />
              <Button variant="secondary" size="sm" className={TOOLBTN} onClick={p.onBulkApply} disabled={!!p.busy}>
                <Copy className="h-3.5 w-3.5" /> Apply rules
              </Button>
              <Button variant="secondary" size="sm" className={TOOLBTN} onClick={p.onBulkUnpublish} disabled={!!p.busy}>Unpublish</Button>
              <Button variant="danger" size="sm" className={TOOLBTN} onClick={p.onBulkDelete} disabled={!!p.busy}>Delete</Button>
            </div>
          ) : (
            <div className="flex items-center gap-2 border-b border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-3 py-2 sm:px-4">
              <Checkbox aria-label="Select all visible charts" checked={false} onChange={p.onSelectAll} />
              <span className="text-[12.5px] text-[var(--text-secondary)]">{plural(p.rows.length, 'chart')}</span>
            </div>
          )}

          {p.productHits.length > 0 && (
            <div className="border-b border-[var(--border-soft)] bg-[var(--info-bg)]/40 px-3 py-2 sm:px-4">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--text-tertiary)]">Products matching “{p.q}”</p>
              <div className="flex flex-wrap gap-1.5">
                {p.productHits.map(h => {
                  const chart = h.chartId ? data?.charts.find(c => c.id === h.chartId) : undefined
                  return (
                    <button key={h.id} type="button" disabled={!chart} onClick={() => chart && p.onOpenChartId(chart.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-soft)] bg-[var(--bg-white)] py-0.5 pl-0.5 pr-2 text-[12px] text-[var(--text-primary)] disabled:opacity-60">
                      {h.image ? <img src={h.image} alt="" className="h-6 w-6 rounded object-cover" /> : <span className="h-6 w-6 rounded bg-[var(--bg-muted)]" />}
                      <span className="max-w-[16rem] truncate">{h.title}</span>
                      <span className={chart ? 'text-[var(--text-link)]' : 'text-[var(--text-tertiary)]'}>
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
              onToggle={() => p.onToggle(c.id)} onOpen={() => p.onOpen(c)} onView={() => p.onView(c)}
              onDuplicate={() => p.onDuplicate(c)} onDelete={() => p.onDelete(c.id)} onForget={() => p.onForget(c.id)} />
          ))}

          {p.rows.length === 0 && (
            <EmptyState icon={<Ruler className="h-6 w-6 text-[var(--text-link)]" />}
              title={p.q || p.statusFilter !== 'all' ? 'No charts match' : 'No size charts yet'}
              hint={p.q || p.statusFilter !== 'all' ? 'Try a different search or status.' : 'Create the first one and assign it to a tag, a collection or a product.'}
              action={p.q || p.statusFilter !== 'all'
                ? <Button variant="secondary" onClick={() => { p.onSearch(''); p.onFilter('all') }}>Clear filters</Button>
                : <Button onClick={() => p.onOpen()}><Plus className="h-4 w-4" /> New chart</Button>} />
          )}
        </div>
      )}
    </div>
  )
}
