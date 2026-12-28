'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ArrowUpRight, Check, ChevronDown, Copy, FileSpreadsheet, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react'
import Skeleton from '@/components/ui/Skeleton'
import FounderDashboard from '@/components/changelog/FounderDashboard'
import { useToast } from '@/components/ui/Toast'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu'
import { DetailDrawer, DetailScreen, EntryDetail, Initials, PageTag } from '@/components/changelog/EntryDetail'
import { ClGlyph, DayGlyph, PulseChart, WeekBars } from '@/components/changelog/Visuals'
import { FilterPopover, FilterSheet, selCount, type FilterSel } from '@/components/changelog/FilterPanel'
import { useDebounced } from '@/lib/useDebounced'
import {
  RANGES, agoLabel, clip, countBy, dailyCounts, dayLabel, filterEntries, firstLine, monthStats, pageHue, sheetUrl, splitTitle, weeklyCounts,
  type ChangelogEntry,
} from '@/lib/website-changelog'

const PAGE_SIZE = 50
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1'
const CONTROL = `inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-3.5 text-[14px] font-semibold text-[var(--text-primary)] transition-[border-color,box-shadow] hover:border-[var(--border-mid)] hover:shadow-[var(--shadow-xs)] ${FOCUS}`
/** URL keys for the three multi-select filters (repeated params: ?page=PDP&page=Header). */
const SEL_KEYS = { pages: 'page', people: 'by', stages: 'stage' } as const

interface ApiError { error: string; code?: string; serviceAccount?: string; sheetId?: string }
type Layout = 'split' | 'drawer' | 'phone'

/** useSearchParams needs a Suspense boundary above it. */
export default function ChangelogPage() {
  return <Suspense fallback={null}><ChangelogWorkspace /></Suspense>
}

/** Every piece of view state lives in the query string, so a filtered view or an open row can be shared. */
function useQuery() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const set = useCallback((patch: Record<string, string | string[] | null>, push = false) => {
    const q = new URLSearchParams(params.toString())
    for (const [k, v] of Object.entries(patch)) {
      q.delete(k)
      for (const x of [v ?? []].flat()) if (x) q.append(k, x)
    }
    const url = q.size ? `${pathname}?${q}` : pathname
    if (push) router.push(url, { scroll: false })
    else router.replace(url, { scroll: false })
  }, [params, pathname, router])
  return [params, set] as const
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

function useHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [h, setH] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setH(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, h] as const
}

function ChangelogWorkspace() {
  const [params, setQuery] = useQuery()
  const founder = params.get('view') === 'founder'
  return <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
    <nav aria-label="Changelog views" className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-muted)] p-1">
      {[{label:'Change log',value:false},{label:'Founder dashboard',value:true}].map(tab=><button key={tab.label} type="button" aria-pressed={founder===tab.value} onClick={()=>setQuery({view:tab.value?'founder':null})} className={"min-h-11 rounded-lg px-3 text-sm font-semibold "+FOCUS+" "+(founder===tab.value?"bg-[var(--text-primary)] text-[var(--bg-white)]":"text-[var(--text-secondary)]")}>{tab.label}</button>)}
    </nav>
    {founder?<FounderDashboard changeId={params.get('changeId')??''}/>:<ChangelogScreen/>}
  </div>
}

function ChangelogScreen() {
  const [entries, setEntries] = useState<ChangelogEntry[]>([])
  const [sheetId, setSheetId] = useState('')
  const [now, setNow] = useState(0)
  const [error, setError] = useState<ApiError | null>(null)
  const [loading, setLoading] = useState(true)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [rootRef, width] = useWidth<HTMLDivElement>()
  const [barRef, barH] = useHeight<HTMLDivElement>()
  const layout: Layout = width >= 1100 ? 'split' : width >= 768 ? 'drawer' : 'phone'

  const [params, setQuery] = useQuery()
  const q = params.get('q') ?? ''
  const range = params.get('range') ?? 'all'
  const sel: FilterSel = useMemo(() => ({
    pages: params.getAll(SEL_KEYS.pages), people: params.getAll(SEL_KEYS.people), stages: params.getAll(SEL_KEYS.stages),
  }), [params])
  const rowParam = params.get('row') ?? ''

  const [text, setText] = useState(q)
  const debounced = useDebounced(text, 250)
  useEffect(() => { if (debounced !== q) setQuery({ q: debounced }) }, [debounced]) // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/changelog', { cache: 'no-store' })
      const json = await res.json()
      if (json.sheetId) setSheetId(json.sheetId)
      if (!res.ok) { setError(json as ApiError); return }
      setError(null)
      setEntries(json.entries)
      setNow(Date.now())
    } catch (e) {
      setError({ error: e instanceof Error ? e.message : 'Could not load the change log' })
    } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  const inRange = useMemo(() => filterEntries(entries, { range }, now), [entries, range, now])
  const filtered = useMemo(() => filterEntries(inRange, { q, ...sel }, now), [inRange, q, sel, now])
  const options = useMemo(() => ({ pages: countBy(inRange, 'pageLabel'), people: countBy(inRange, 'by'), stages: countBy(inRange, 'stage') }), [inRange])

  const filterKey = [q, range, ...sel.pages, '|', ...sel.people, '|', ...sel.stages].join('\u0001')
  const [limit, setLimit] = useState({ key: filterKey, n: PAGE_SIZE })
  const shown = filtered.slice(0, limit.key === filterKey ? limit.n : PAGE_SIZE)
  const groups: { day: string; items: ChangelogEntry[] }[] = []
  for (const e of shown) {
    if (groups.at(-1)?.day !== e.day) groups.push({ day: e.day, items: [] })
    groups.at(-1)!.items.push(e)
  }
  const dayCount = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of filtered) m.set(e.day, (m.get(e.day) ?? 0) + 1)
    return m
  }, [filtered])

  // The split view always shows something: the ?row entry, else the newest match.
  const picked = entries.find(e => String(e.row) === rowParam) ?? null
  const selected = layout === 'split' ? picked ?? filtered[0] ?? null : picked

  // A shared ?row link lands with that row scrolled into view (once, after the first load).
  const scrolled = useRef(false)
  useEffect(() => {
    if (scrolled.current || !entries.length || !rowParam) return
    scrolled.current = true
    document.querySelector(`[data-row="${CSS.escape(rowParam)}"]`)?.scrollIntoView({ block: 'center' })
  }, [entries, rowParam])

  const openRow = (row: number) => setQuery({ row: String(row) }, layout !== 'split')
  const onListKey = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return
    const cur = (ev.target as HTMLElement).closest<HTMLElement>('[data-row]')
    if (!cur) return
    const i = shown.findIndex(e => String(e.row) === cur.dataset.row)
    const next = shown[i + (ev.key === 'ArrowDown' ? 1 : -1)]
    if (!next) return
    ev.preventDefault()
    ev.currentTarget.querySelector<HTMLElement>(`[data-row="${next.row}"]`)?.focus()
    if (layout === 'split') setQuery({ row: String(next.row) })
  }

  const active = selCount(sel)
  const anyFilter = !!(q || active || range !== 'all')
  const clearAll = () => { setText(''); setQuery({ q: null, range: null, page: null, by: null, stage: null }) }
  const applySel = (s: FilterSel) => { setFiltersOpen(false); setQuery({ page: s.pages, by: s.people, stage: s.stages }) }
  const removeSel = (k: keyof FilterSel, v: string) => setQuery({ [SEL_KEYS[k]]: sel[k].filter(x => x !== v) })
  const rangeLabel = RANGES.find(r => r.key === range)?.label ?? 'All time'
  // Desktop: the four busiest pages as one-tap chips; any other active filter shows as a removable chip.
  const quick = options.pages.slice(0, 4)
  const chips = (Object.keys(SEL_KEYS) as (keyof FilterSel)[]).flatMap(k => sel[k]
    .filter(v => !(k === 'pages' && layout !== 'phone' && quick.some(o => o.value === v)))
    .map(v => [k, v] as const))

  const filterButton = (
    <button type="button" onClick={() => setFiltersOpen(o => !o)} aria-expanded={filtersOpen} aria-haspopup="dialog"
      className={`${CONTROL} flex-1 justify-center min-[480px]:flex-none`}>
      <SlidersHorizontal className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" /> Filters
      {active > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--brand-primary)] px-1.5 text-[11px] font-semibold text-[var(--primary-foreground)]">{active}</span>}
    </button>
  )

  return (
    <div ref={rootRef} className="mx-auto flex max-w-[1400px] flex-col gap-5" style={{ ['--cl-bar' as string]: `${barH}px` }}>
      <Header entries={entries} now={now} sheetId={sheetId} layout={layout} />
      {!error && <StatsStrip entries={entries} now={now} layout={layout} />}

      {error ? <ErrorPanel error={error} sheetId={sheetId} onRetry={() => void load()} /> : (
        <div className="flex min-w-0 flex-col">
          {/* Toolbar: sticks under the app header; the day headers stick under it. */}
          <div ref={barRef} className="sticky top-0 z-20 -mx-1 flex flex-col gap-2 bg-[color-mix(in_srgb,var(--bg-base)_78%,transparent)] px-1 py-2 backdrop-blur-md">
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative flex min-w-0 flex-[1_1_100%] items-center min-[480px]:flex-1">
                <span className="sr-only">Search changes</span>
                <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-tertiary)]" aria-hidden="true" />
                <input type="search" value={text} onChange={e => setText(e.target.value)} placeholder="Search changes, pages, files"
                  className={`h-11 w-full min-w-0 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] pl-10 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] transition-colors hover:border-[var(--border-mid)] ${FOCUS}`} />
              </label>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className={`${CONTROL} flex-1 justify-center min-[480px]:flex-none`} aria-label={`Date range: ${rangeLabel}`}>
                    {rangeLabel} <ChevronDown className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {RANGES.map(r => (
                    <DropdownMenuItem key={r.key} onSelect={() => setQuery({ range: r.key === 'all' ? null : r.key })} className="justify-between">
                      {r.label}{range === r.key && <Check className="h-4 w-4 text-[var(--text-link)]" aria-hidden="true" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              {layout === 'phone' ? filterButton : (
                <FilterPopover open={filtersOpen} onClose={() => setFiltersOpen(false)} options={options} value={sel} onApply={applySel}>
                  {filterButton}
                </FilterPopover>
              )}
            </div>
            {layout !== 'phone' && quick.length > 0 && (
              <div role="group" aria-label="Quick page filters" className="flex flex-wrap gap-2">
                {[{ value: '', count: inRange.length }, ...quick].map(o => {
                  const on = o.value ? sel.pages.includes(o.value) : !sel.pages.length
                  return (
                    <button key={o.value || 'all'} type="button" aria-pressed={on}
                      onClick={() => setQuery({ page: !o.value ? null : on ? sel.pages.filter(x => x !== o.value) : [...sel.pages, o.value] })}
                      className={`inline-flex h-[34px] max-w-full items-center gap-[8px] rounded-full border px-3 text-[13px] font-semibold transition-colors ${FOCUS} ${on
                        ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-white)]'
                        : 'border-[var(--border-primary)] bg-[var(--bg-white)] text-[var(--text-primary)] hover:bg-[var(--bg-page-alt)]'}`}>
                      {o.value && <span className="h-2 w-2 flex-none rounded-full" style={{ background: pageHue(o.value) }} aria-hidden="true" />}
                      <span className="truncate" title={o.value.length > 32 ? o.value : undefined}>{o.value ? clip(o.value) : 'All pages'}</span>
                      <span className={`font-medium ${on ? 'opacity-70' : 'text-[var(--text-tertiary)]'}`}>{o.count.toLocaleString('en-IN')}</span>
                    </button>
                  )
                })}
              </div>
            )}
            {chips.length > 0 && (
              <ul className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0" aria-label="Active filters">
                {chips.map(([k, v]) => (
                  <li key={`${k}:${v}`} className="min-w-0 max-w-full">
                    <button type="button" onClick={() => removeSel(k, v)} aria-label={`Remove filter ${v}`}
                      className={`inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-[var(--border-primary)] bg-[var(--bg-white)] pl-2.5 pr-2 text-xs font-semibold text-[var(--text-primary)] transition-[border-color] hover:border-[var(--border-mid)] sm:min-h-7 ${FOCUS}`}>
                      {k === 'pages' ? <PageTag page={v} /> : <span className="truncate">{v}</span>}
                      <X className="h-3 w-3 flex-none text-[var(--text-tertiary)]" aria-hidden="true" />
                    </button>
                  </li>
                ))}
                <li>
                  <button type="button" onClick={() => setQuery({ page: null, by: null, stage: null })}
                    className={`min-h-11 rounded-full px-2 text-xs font-semibold text-[var(--text-link)] sm:min-h-7 ${FOCUS}`}>Clear all</button>
                </li>
              </ul>
            )}
          </div>

          <div className={layout === 'split' ? 'grid items-start gap-5 [grid-template-columns:minmax(0,1fr)_clamp(420px,38%,480px)]' : ''}>
            <div className="flex min-w-0 flex-col" onKeyDown={onListKey}>
              <div className="flex items-baseline justify-between gap-3 px-1 pb-1 pt-1">
                <h2 className="sr-only">Changes</h2>
                {!loading && (
                  <span className="text-[13px] text-[var(--text-tertiary)]">
                    {filtered.length.toLocaleString('en-IN')} {filtered.length === 1 ? 'change' : 'changes'}{anyFilter ? ' match' : ''}
                  </span>
                )}
              </div>
              {loading && !entries.length ? <ListSkeleton /> : !filtered.length ? (
                <EmptyMatch filtered={anyFilter} onClear={clearAll} />
              ) : (
                <>
                  {groups.map(g => {
                    const n = dayCount.get(g.day) ?? g.items.length
                    return (
                      <section key={g.day || 'none'} aria-label={dayLabel(g.day, now)}>
                        <h3 className="sticky z-10 m-0 flex items-center gap-2 bg-[color-mix(in_srgb,var(--bg-base)_78%,transparent)] px-1 pb-2 pt-3.5 text-[13px] font-semibold text-[var(--text-primary)] backdrop-blur-md" style={{ top: 'var(--cl-bar)' }}>
                          {layout !== 'phone' && <DayGlyph />}{dayLabel(g.day, now)} <span className="font-medium text-[var(--text-tertiary)]">{n} {n === 1 ? 'change' : 'changes'}</span>
                        </h3>
                        <ul className="m-0 flex list-none flex-col overflow-hidden rounded-[14px] border border-[var(--border-primary)] bg-[var(--bg-white)] p-0">
                          {g.items.map((e, i) => <Row key={e.row} e={e} i={i} last={i === g.items.length - 1} compact={layout === 'phone'} selected={selected?.row === e.row} onOpen={() => openRow(e.row)} />)}
                        </ul>
                      </section>
                    )
                  })}
                  {shown.length < filtered.length && (
                    <button type="button" onClick={() => setLimit({ key: filterKey, n: shown.length + PAGE_SIZE })}
                      className={`mt-3 min-h-11 self-center rounded-xl px-4 text-sm font-semibold text-[var(--text-link)] transition-colors hover:bg-[var(--brand-tint)] ${FOCUS}`}>
                      Show more · {(filtered.length - shown.length).toLocaleString('en-IN')} left
                    </button>
                  )}
                </>
              )}
            </div>

            {layout === 'split' && (
              <aside aria-label="Change details" className="sticky mt-[30px] overflow-y-auto rounded-[18px] border border-[var(--border-primary)] bg-[var(--bg-white)] p-[22px]"
                style={{ top: 'calc(var(--cl-bar) + 12px)', maxHeight: 'calc(100dvh - 60px - var(--cl-bar) - 24px)' }}>
                {selected ? <EntryDetail key={selected.row} entry={selected} sheetId={sheetId} />
                  : loading ? <div className="flex flex-col gap-3"><Skeleton height="14px" width="60%" /><Skeleton height="20px" /><Skeleton height="60px" /></div>
                  : <p className="m-0 text-sm text-[var(--text-tertiary)]">Pick a change to see it in full.</p>}
              </aside>
            )}
          </div>
        </div>
      )}

      {layout === 'drawer' && <DetailDrawer entry={selected} sheetId={sheetId} onClose={() => setQuery({ row: null })} />}
      {layout === 'phone' && (
        <>
          <DetailScreen entry={selected} sheetId={sheetId} onClose={() => setQuery({ row: null })} />
          <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} options={options} value={sel} onApply={applySel} />
        </>
      )}
    </div>
  )
}

/** Header card: title block left, the 30-day pulse right (≥768 px); on phones the pulse is a compact card below. */
function Header({ entries, now, sheetId, layout }: { entries: ChangelogEntry[]; now: number; sheetId: string; layout: Layout }) {
  const ready = entries.length > 0 && now > 0
  const days = useMemo(() => (ready ? dailyCounts(entries, now, 30) : []), [entries, now, ready])
  const peak = days.reduce((m, d) => Math.max(m, d.count), 0)
  if (layout === 'phone') {
    return (
      <header className="animate-slide-up flex min-w-0 flex-col gap-3.5">
        <div className="flex flex-col gap-1">
          <p className="m-0 text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--text-link)]">Website · change log</p>
          <h1 className="font-display m-0 text-[28px] font-semibold leading-[1.1] tracking-[-.03em] text-[var(--text-primary)]">Change log</h1>
        </div>
        {ready && (
          <div className="flex flex-col gap-0.5 rounded-[14px] border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 pb-1.5 pt-2.5">
            <div className="flex justify-between gap-2 text-[12px]">
              <span className="font-semibold text-[var(--text-mid)]">Changes per day</span>
              <span className="text-[var(--text-tertiary)]">last 30 days · peak {peak}</span>
            </div>
            <PulseChart days={days} compact />
          </div>
        )}
      </header>
    )
  }
  return (
    <header className="animate-slide-up flex min-w-0 flex-wrap overflow-hidden rounded-[20px] border border-[var(--border-primary)] bg-[var(--bg-white)]">
      <div className="flex min-w-0 flex-[999_1_420px] flex-col justify-center gap-2 px-7 py-[26px]">
        <p className="m-0 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--text-link)]">
          <span className="h-[7px] w-[7px] rounded-full bg-[var(--success-mid)]" aria-hidden="true" /> Website · change log
        </p>
        <h1 className="font-display m-0 text-[34px] font-semibold leading-[1.05] tracking-[-.03em] text-[var(--text-primary)]">Change log</h1>
        <p className="m-0 text-sm text-[var(--text-secondary)]">Every change to the live store, newest first — straight from the Master Change Log sheet.</p>
        {sheetId && (
          <a href={sheetUrl(sheetId)} target="_blank" rel="noreferrer" className={`${CONTROL} mt-1.5 h-10 self-start rounded-[10px] text-sm`}>
            <FileSpreadsheet className="h-4 w-4 text-[var(--success-text)]" aria-hidden="true" /> Open the sheet
          </a>
        )}
      </div>
      <div className="flex min-w-0 flex-[1_1_400px] flex-col justify-center gap-1 border-[var(--border-soft)] bg-[var(--bg-elevated)] px-5 pb-3 pt-4 [border-left-width:1px]">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-xs font-semibold text-[var(--text-mid)]">Changes per day</span>
          <span className="text-[12px] text-[var(--text-tertiary)]">last 30 days</span>
        </div>
        {ready ? <PulseChart days={days} /> : <div className="py-4"><Skeleton height="110px" borderRadius="12px" /></div>}
      </div>
    </header>
  )
}

/** This month · last change · most changed · last 12 weeks, with the DAM duotone glyphs. */
function StatsStrip({ entries, now, layout }: { entries: ChangelogEntry[]; now: number; layout: Layout }) {
  const ready = entries.length > 0 && now > 0
  if (!ready) return null
  const month = monthStats(entries, now)
  const latest = entries.find(e => e.day)
  const weeks = weeklyCounts(entries, now, 12)
  const ago = latest ? agoLabel(latest, now) : '—'
  const cell = 'flex min-w-0 border-[var(--border-soft)]'
  if (layout === 'phone') {
    return (
      <section aria-label="This month" className="flex overflow-hidden rounded-[14px] border border-[var(--border-primary)] bg-[var(--bg-white)]">
        <div className={`${cell} flex-1 flex-col gap-0.5 px-3 py-2.5`}>
          <span className="text-[11px] text-[var(--text-tertiary)]">This month</span>
          <span className="font-display text-lg font-semibold text-[var(--text-primary)]">{month.count.toLocaleString('en-IN')}</span>
        </div>
        <div className={`${cell} flex-[1.3] flex-col gap-0.5 border-l px-3 py-2.5`}>
          <span className="text-[11px] text-[var(--text-tertiary)]">Last change</span>
          <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">{ago}{latest?.by ? ` · ${latest.by}` : ''}</span>
        </div>
        <div className={`${cell} flex-1 flex-col gap-1.5 border-l px-3 py-2.5`}>
          <span className="text-[11px] text-[var(--text-tertiary)]">12 weeks</span>
          <WeekBars weeks={weeks} compact />
        </div>
      </section>
    )
  }
  const top = month.topPage
  return (
    <section aria-label="This month" className="animate-slide-up grid overflow-hidden rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]" style={{ animationDelay: '.06s' }}>
      <div className={`${cell} items-center gap-3 px-5 py-4`}>
        <ClGlyph kind="calendar" />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs text-[var(--text-tertiary)]">This month</span>
          <span className="font-display text-2xl font-semibold tracking-[-.02em] text-[var(--text-primary)]">{month.count.toLocaleString('en-IN')} <span className="font-sans text-[13px] font-medium text-[var(--text-tertiary)]">{month.count === 1 ? 'change' : 'changes'}</span></span>
        </div>
      </div>
      <div className={`${cell} items-center gap-3 border-l px-5 py-4`}>
        <ClGlyph kind="alarm" />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs text-[var(--text-tertiary)]">Last change</span>
          <span className="truncate text-[15px] font-semibold text-[var(--text-primary)]">{ago}{latest?.by && <span className="font-medium text-[var(--text-tertiary)]"> · {latest.by}</span>}</span>
        </div>
      </div>
      <div className={`${cell} items-center gap-3 border-l px-5 py-4`}>
        <ClGlyph kind="clipboard" />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs text-[var(--text-tertiary)]">Most changed this month</span>
          <span className="truncate text-[15px] font-semibold text-[var(--text-primary)]" title={top && top.value.length > 32 ? top.value : undefined}>
            {top ? <>{clip(top.value)}<span className="font-medium text-[var(--text-tertiary)]"> · {top.count}</span></> : '—'}
          </span>
        </div>
      </div>
      <div className={`${cell} flex-col justify-center gap-1.5 border-l px-5 py-3.5`}>
        <span className="text-xs text-[var(--text-tertiary)]">Last 12 weeks · {weeks[weeks.length - 1].count} this week</span>
        <WeekBars weeks={weeks} />
      </div>
    </section>
  )
}

function Row({ e, selected, onOpen, i, last, compact }: { e: ChangelogEntry; selected: boolean; onOpen: () => void; i: number; last: boolean; compact: boolean }) {
  const impact = firstLine(e.impact)
  const { title, summary } = e.cleanTitle ? { title: e.cleanTitle, summary: e.cleanSummary } : splitTitle(e.description)
  const sub = firstLine(summary)
  const hue = pageHue(e.pageLabel)
  const state = selected
    ? 'bg-[color-mix(in_srgb,var(--brand-primary)_8%,var(--bg-white))] shadow-[inset_0_0_0_1.5px_var(--brand-primary)]'
    : 'hover:bg-[color-mix(in_srgb,var(--brand-primary)_3%,var(--bg-white))]'
  const Title = <span className="truncate text-[15px] font-semibold leading-snug text-[var(--text-primary)]" title={title}>{title || 'No description'}</span>
  const Sub = sub ? <span className="block w-full min-w-0 truncate text-[13px] leading-5 text-[var(--text-tertiary)]" title={sub.length > 60 ? sub.slice(0, 400) : undefined}>{sub}</span> : null
  return (
    <li className={i ? 'border-t border-[var(--border-soft)]' : ''}>
      <button type="button" data-row={e.row} onClick={onOpen} aria-current={selected || undefined}
        style={{ scrollMarginTop: 'calc(var(--cl-bar) + 44px)' }}
        className={`flex w-full items-start text-left transition-[background-color,box-shadow] duration-150 ${compact ? 'flex-col gap-1 px-3.5 py-[12px]' : 'gap-3 px-4 py-3.5'} ${FOCUS} focus-visible:ring-inset focus-visible:ring-offset-0 ${state}`}>
        {compact ? (
          <>
            <span className="flex w-full min-w-0 justify-between gap-2">{Title}<span className="flex-none text-xs tabular-nums text-[var(--text-tertiary)]">{e.time}</span></span>
            {Sub}
            <span className="flex min-w-0 max-w-full items-center gap-2 text-xs text-[var(--text-secondary)]"><PageTag page={e.pageLabel} /></span>
          </>
        ) : (
          <>
            <span className="w-[58px] flex-none whitespace-nowrap pt-0.5 text-xs tabular-nums text-[var(--text-tertiary)]">{e.time || '—'}</span>
            {/* Timeline rail: one node per change in the page's colour, joined by a 2px line. */}
            <span className="relative w-3 flex-none self-stretch" aria-hidden="true">
              <span className="absolute left-[5px] w-0.5 bg-[color-mix(in_srgb,var(--brand-primary)_14%,var(--border-soft))]"
                style={{ top: i ? -15 : 10, bottom: last ? 'calc(100% - 10px)' : -15 }} />
              <span className="cl-node absolute left-0 top-1 box-border h-3 w-3 rounded-full border-[2.5px] border-[var(--bg-white)]"
                style={{ background: hue, boxShadow: `0 0 0 1px ${hue}`, animationDelay: `${Math.min(i, 10) * 60}ms` }} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              {Title}
              {Sub}
              <span className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span className="min-w-0 max-w-[260px] flex-none"><PageTag page={e.pageLabel} /></span>
                {impact && <span className="min-w-0 max-w-[220px] truncate rounded-md bg-[var(--bg-muted)] px-[8px] py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">{impact}</span>}
                {e.files.length > 1 && <span className="flex-none text-[var(--text-tertiary)]">{e.files.length} files</span>}
              </span>
            </span>
            {e.by && <span className="flex-none" title={e.by}><Initials name={e.by} size={24} /><span className="sr-only">by {e.by}</span></span>}
          </>
        )}
      </button>
    </li>
  )
}

function ListSkeleton() {
  return (
    <div className="mt-3 flex flex-col gap-1 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-3" aria-busy="true" aria-label="Loading changes">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="grid grid-cols-[56px_minmax(0,1fr)] gap-3 px-1 py-2.5">
          <Skeleton height="12px" width="36px" />
          <div className="flex flex-col gap-2"><Skeleton height="15px" width={`${55 + ((i * 17) % 40)}%`} /><Skeleton height="11px" width="40%" /></div>
        </div>
      ))}
    </div>
  )
}

function EmptyMatch({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return (
    <div className="mt-3 flex flex-col items-center gap-2.5 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-5 py-12 text-center">
      {/* A page of lines under a magnifier: nothing found. */}
      <svg width="88" height="72" viewBox="0 0 96 80" fill="none" aria-hidden="true">
        <rect x="14" y="8" width="52" height="64" rx="8" style={{ fill: 'var(--bg-page-alt)', stroke: 'var(--border-mid)' }} strokeWidth="1.5" />
        <path d="M24 24h32M24 34h24M24 44h28M24 54h16" style={{ stroke: 'var(--border-mid)' }} strokeWidth="2" strokeLinecap="round" />
        <circle cx="64" cy="48" r="13" style={{ fill: 'var(--bg-white)', stroke: 'var(--text-link)' }} strokeWidth="2.5" />
        <path d="m73.5 57.5 9 9" style={{ stroke: 'var(--text-link)' }} strokeWidth="3" strokeLinecap="round" />
      </svg>
      <p className="font-display m-0 text-base font-semibold text-[var(--text-primary)]">{filtered ? 'No changes match' : 'No changes yet'}</p>
      <p className="m-0 max-w-[42ch] text-[14px] text-[var(--text-secondary)]">
        {filtered ? 'Try a wider date range or fewer filters.' : 'Rows added to the Master Change Log sheet show up here.'}
      </p>
      {filtered && <button type="button" onClick={onClear} className={`${CONTROL} mt-1`}>Clear filters</button>}
    </div>
  )
}

function ErrorPanel({ error, sheetId, onRetry }: { error: ApiError; sheetId: string; onRetry: () => void }) {
  const toast = useToast()
  const copy = async (s: string) => {
    try { await navigator.clipboard.writeText(s); toast.show('Email copied', { tone: 'success' }) }
    catch { toast.show('Could not copy — select the email instead', { tone: 'error' }) }
  }
  const notShared = error.code === 'not-shared'
  return (
    <section className="animate-slide-up flex min-w-0 flex-col gap-4 rounded-[20px] border border-[var(--border-primary)] bg-[var(--bg-white)] p-5 sm:p-7" role="alert">
      <h2 className="font-display m-0 text-xl font-semibold tracking-[-.015em] text-[var(--text-primary)]">
        {notShared ? 'The sheet isn’t shared with the Lister yet'
          : error.code === 'no-credentials' ? 'Google access isn’t set up on this server'
          : 'The change log could not be read'}
      </h2>
      {notShared ? (
        <>
          <p className="m-0 max-w-[62ch] text-sm leading-relaxed text-[var(--text-secondary)]">
            Ask whoever owns the Master Change Log sheet to open Share and add the Lister’s Google service account below.
            Viewer access is enough. The change log appears here within a minute of sharing.
          </p>
          {error.serviceAccount && (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <code className="min-w-0 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-3 py-2 font-mono text-[13px] text-[var(--text-primary)] [overflow-wrap:anywhere]">{error.serviceAccount}</code>
              <button type="button" onClick={() => void copy(error.serviceAccount!)} className={CONTROL} aria-label="Copy the service account email">
                <Copy className="h-4 w-4" aria-hidden="true" /> Copy
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="m-0 max-w-[62ch] text-sm leading-relaxed text-[var(--text-secondary)] [overflow-wrap:anywhere]">
          {error.code === 'no-credentials'
            ? 'The server has no Google service account configured, so it cannot read the sheet. Add GOOGLE_SERVICE_ACCOUNT_JSON_BASE64 to the environment.'
            : error.error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onRetry} className={CONTROL}><RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again</button>
        {sheetId && (
          <a href={sheetUrl(sheetId)} target="_blank" rel="noreferrer" className={CONTROL}>
            Open in Google Sheets <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}
      </div>
    </section>
  )
}
