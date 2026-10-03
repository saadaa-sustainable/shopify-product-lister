'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { ArrowUpRight, ChevronDown, Copy, FileSpreadsheet, RefreshCw, Search, X } from 'lucide-react'
import Skeleton from '@/components/ui/Skeleton'
import { useToast } from '@/components/ui/Toast'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu'
import { initialsOf } from '@/components/Sidebar'
import { EntryDrawer, StagePill } from '@/components/changelog/EntryDrawer'
import { useUrlParam } from '@/lib/use-url-param'
import { useDebounced } from '@/lib/useDebounced'
import {
  RANGES, agoLabel, countBy, dayLabel, filterEntries, firstLine, monthStats, sheetUrl, type ChangelogEntry,
} from '@/lib/website-changelog'

const PAGE_SIZE = 50
const TOP_PAGES = 8
const CARD = 'rounded-[20px] border border-[var(--border-primary)] bg-[var(--bg-white)]'
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2'

interface ApiError { error: string; code?: string; serviceAccount?: string; sheetId?: string }

/** useSearchParams (via useUrlParam) needs a Suspense boundary above it. */
export default function ChangelogPage() {
  return <Suspense fallback={null}><ChangelogScreen /></Suspense>
}

function ChangelogScreen() {
  const router = useRouter()
  const pathname = usePathname()
  const [entries, setEntries] = useState<ChangelogEntry[]>([])
  const [sheetId, setSheetId] = useState('')
  const [now, setNow] = useState(0)
  const [error, setError] = useState<ApiError | null>(null)
  const [loading, setLoading] = useState(true)

  const [q, setQ] = useUrlParam('q')
  const [page, setPage] = useUrlParam('page')
  const [by, setBy] = useUrlParam('by')
  const [stage, setStage] = useUrlParam('stage')
  const [range, setRange] = useUrlParam('range', 'all')
  const [rowParam, setRowParam] = useUrlParam('row')

  const [text, setText] = useState(q)
  const debounced = useDebounced(text, 250)
  useEffect(() => { if (debounced !== q) setQ(debounced) }, [debounced]) // eslint-disable-line react-hooks/exhaustive-deps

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
  const filtered = useMemo(() => filterEntries(inRange, { q, page, by, stage }, now), [inRange, q, page, by, stage, now])

  const filterKey = [q, page, by, stage, range].join('|')
  const [limit, setLimit] = useState({ key: filterKey, n: PAGE_SIZE })
  const shown = filtered.slice(0, limit.key === filterKey ? limit.n : PAGE_SIZE)
  const groups: { day: string; items: ChangelogEntry[] }[] = []
  for (const e of shown) {
    if (groups.at(-1)?.day !== e.day) groups.push({ day: e.day, items: [] })
    groups.at(-1)!.items.push(e)
  }

  const open = entries.find(e => String(e.row) === rowParam) ?? null
  const anyFilter = !!(q || page || by || stage || range !== 'all')
  const clear = () => { setText(''); router.replace(pathname, { scroll: false }) }

  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-8">
      <Hero entries={entries} now={now} sheetId={sheetId} />

      {error ? <ErrorPanel error={error} sheetId={sheetId} onRetry={() => void load()} /> : (
        <section className="animate-slide-up flex min-w-0 flex-col gap-5" style={{ animationDelay: '.08s' }} aria-label="Changes">
          <div className={`${CARD} flex min-w-0 flex-col gap-4 p-4 sm:p-5`}>
            <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center">
              <label className="relative flex min-w-0 flex-1 items-center">
                <span className="sr-only">Search changes</span>
                <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-tertiary)]" aria-hidden="true" />
                <input type="search" value={text} onChange={e => setText(e.target.value)}
                  placeholder="Search changes, pages, files"
                  className={`min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] pl-10 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] transition-colors hover:border-[var(--border-mid)] ${FOCUS}`} />
              </label>
              <div role="group" aria-label="Date range" className="grid min-w-0 grid-cols-2 rounded-xl min-[460px]:grid-cols-4 border border-[var(--border-primary)] bg-[var(--bg-page-alt)] p-1">
                {RANGES.map(r => (
                  <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => setRange(r.key)}
                    className={`min-h-11 min-w-0 truncate rounded-lg px-2.5 text-[13px] font-semibold transition-[background-color,box-shadow] sm:px-3.5 ${FOCUS} ${range === r.key ? 'bg-[var(--bg-white)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}>
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            <ChipRow label="Page" all="All pages" value={page} onChange={setPage} options={countBy(inRange, 'page')} />
            <ChipRow label="Changed by" all="Everyone" value={by} onChange={setBy} options={countBy(inRange, 'by')} />
            <ChipRow label="Stage" all="Any stage" value={stage} onChange={setStage} options={countBy(inRange, 'stage')} />
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-display m-0 text-[22px] font-bold tracking-[-.02em] text-[var(--text-primary)] sm:text-[26px]">Changes</h2>
            {!loading && (
              <span className="text-sm text-[var(--text-tertiary)]">
                {filtered.length.toLocaleString('en-IN')} {filtered.length === 1 ? 'change' : 'changes'}{anyFilter ? ' match' : ''}
              </span>
            )}
          </div>

          {loading && !entries.length ? <ListSkeleton /> : !filtered.length ? (
            <EmptyMatch filtered={anyFilter} onClear={clear} />
          ) : (
            <div className={CARD}>
              {groups.map((g, gi) => (
                <div key={g.day || 'none'}>
                  <h3 className={`sticky top-0 z-10 m-0 flex items-baseline justify-between gap-3 border-b border-[var(--border-soft)] bg-[var(--bg-white)] px-4 py-2.5 text-[13px] font-semibold text-[var(--text-primary)] sm:px-5 ${gi === 0 ? 'rounded-t-[20px]' : 'border-t'}`}>
                    {dayLabel(g.day, now)}
                    <span className="text-xs font-normal text-[var(--text-tertiary)]">{g.items.length}{g === groups.at(-1) && shown.length < filtered.length ? '+' : ''}</span>
                  </h3>
                  <ul className="m-0 flex list-none flex-col gap-0.5 p-1.5 sm:p-2">
                    {g.items.map(e => <Row key={e.row} e={e} onOpen={() => setRowParam(String(e.row), { push: true })} />)}
                  </ul>
                </div>
              ))}
              {shown.length < filtered.length && (
                <div className="border-t border-[var(--border-soft)] p-3 text-center">
                  <button type="button" onClick={() => setLimit({ key: filterKey, n: shown.length + PAGE_SIZE })}
                    className={`min-h-11 rounded-lg px-4 text-sm font-semibold text-[var(--text-link)] transition-colors hover:bg-[var(--brand-tint)] ${FOCUS}`}>
                    Show more · {(filtered.length - shown.length).toLocaleString('en-IN')} left
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <EntryDrawer entry={open} sheetId={sheetId} onClose={() => setRowParam(null)} />
    </div>
  )
}

function Hero({ entries, now, sheetId }: { entries: ChangelogEntry[]; now: number; sheetId: string }) {
  const ready = entries.length > 0 && now > 0
  const month = ready ? monthStats(entries, now) : null
  const latest = ready ? entries.find(e => e.day) : undefined
  const stats: [string, string][] = [
    [month ? month.count.toLocaleString('en-IN') : '—', 'changes this month'],
    [latest ? agoLabel(latest, now) : '—', latest?.by ? `last change · ${latest.by}` : 'last change'],
    [month?.topPage?.value ?? '—', month?.topPage ? `most changed this month · ${month.topPage.count}` : 'most changed page this month'],
  ]
  return (
    <section className={`animate-slide-up flex min-w-0 flex-col gap-[22px] rounded-3xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-5 py-8 sm:px-12 sm:pb-11 sm:pt-12`}>
      <div className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[.14em] text-[var(--text-link)]">
        <span className="h-2 w-2 rounded-full bg-[var(--success-mid)]" aria-hidden="true" />
        Website · change log
      </div>
      <h1 className="font-display m-0 text-[40px] font-bold leading-[1.02] tracking-[-.035em] text-[var(--text-primary)] sm:text-[52px]">Change log</h1>
      <p className="m-0 max-w-[60ch] text-base leading-[1.55] text-[var(--text-secondary)] sm:text-[17px]">
        Every change the website team ships, read live from the master change log sheet, newest first.
      </p>
      {sheetId && (
        <div className="mt-1 flex flex-wrap gap-3">
          <a href={sheetUrl(sheetId)} target="_blank" rel="noreferrer"
            className={`inline-flex min-h-12 items-center gap-2.5 rounded-xl bg-[var(--text-primary)] px-[22px] text-[15px] font-semibold text-[var(--bg-white)] transition-[transform,box-shadow] hover:shadow-[var(--shadow-md)] active:scale-[.98] ${FOCUS}`}>
            <FileSpreadsheet className="h-[18px] w-[18px]" aria-hidden="true" /> Open in Google Sheets
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      )}
      <dl className="m-0 mt-2.5 grid grid-cols-3 border-t border-[var(--border-soft)] pt-[22px]">
        {stats.map(([v, l], i) => (
          <div key={l} className={`flex min-w-0 flex-col-reverse gap-1 ${i ? 'border-l border-[var(--border-soft)] pl-3 sm:pl-5' : 'pr-3'}`}>
            <dt className="min-w-0 text-[12px] leading-snug text-[var(--text-tertiary)] [overflow-wrap:anywhere] sm:text-[13px]">{l}</dt>
            <dd className="font-display m-0 min-w-0 text-lg font-bold leading-tight tracking-[-.02em] text-[var(--text-primary)] [overflow-wrap:anywhere] line-clamp-2 sm:text-[30px]" title={v}>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Chip({ active, onClick, children, label }: { active: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button type="button" aria-pressed={active} aria-label={label} onClick={onClick}
      className={`inline-flex min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-[background-color,border-color] ${FOCUS} ${active
        ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--text-primary)]'
        : 'border-[var(--border-primary)] text-[var(--text-secondary)] hover:border-[var(--border-mid)] hover:text-[var(--text-primary)]'}`}>
      {children}
    </button>
  )
}

function ChipRow({ label, all, value, onChange, options }: {
  label: string; all: string; value: string; onChange: (v: string | null) => void; options: { value: string; count: number }[]
}) {
  if (!options.length && !value) return null
  const top = options.slice(0, TOP_PAGES)
  const rest = options.slice(TOP_PAGES)
  const pinned = value && !top.some(o => o.value === value) ? value : ''
  return (
    <div className="grid min-w-0 gap-2 sm:grid-cols-[96px_minmax(0,1fr)] sm:items-start">
      <span className="text-xs font-semibold uppercase tracking-[.12em] text-[var(--text-tertiary)] sm:pt-3.5">{label}</span>
      <div role="group" aria-label={label} className="flex min-w-0 flex-wrap gap-2">
        <Chip active={!value} onClick={() => onChange(null)}>{all}</Chip>
        {top.map(o => (
          <Chip key={o.value} active={value === o.value} onClick={() => onChange(value === o.value ? null : o.value)}>
            <span className="min-w-0 truncate">{o.value}</span>
            <span className="text-xs font-normal text-[var(--text-tertiary)]">{o.count}</span>
          </Chip>
        ))}
        {pinned && (
          <Chip active onClick={() => onChange(null)} label={`Remove filter ${pinned}`}>
            <span className="min-w-0 truncate">{pinned}</span><X className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
          </Chip>
        )}
        {rest.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-[var(--border-mid)] px-3.5 text-[13px] font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] ${FOCUS}`}>
                More · {rest.length} <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-80 w-[min(20rem,calc(100vw-32px))] overflow-y-auto">
              {rest.map(o => (
                <DropdownMenuItem key={o.value} onSelect={() => onChange(o.value)} className="justify-between">
                  <span className="min-w-0 truncate">{o.value}</span>
                  <span className="text-xs text-[var(--text-tertiary)]">{o.count}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  )
}

function Row({ e, onOpen }: { e: ChangelogEntry; onOpen: () => void }) {
  const line = firstLine(e.description) || 'No description'
  return (
    <li>
      <button type="button" onClick={onOpen}
        className={`grid min-h-14 w-full grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-transparent px-2.5 py-2.5 text-left transition-[border-color,box-shadow] duration-200 hover:border-[var(--border-primary)] hover:shadow-[var(--shadow-xs)] sm:grid-cols-[4.5rem_minmax(0,1fr)_auto] sm:px-3 ${FOCUS}`}>
        <span className="font-mono text-xs text-[var(--text-tertiary)]">{e.time || '—'}</span>
        <span className="flex min-w-0 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2.5">
          <span className="flex max-w-full items-center gap-1.5 sm:contents">
            {e.page && <span className="min-w-0 max-w-full flex-none truncate rounded-md bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] sm:max-w-[12rem]">{e.page}</span>}
            <span className="flex-none min-[420px]:hidden"><StagePill stage={e.stage} /></span>
          </span>
          <span className="block w-full min-w-0 truncate text-sm text-[var(--text-primary)]">{line}</span>
        </span>
        <span className="flex items-center gap-2">
          {e.by && (
            <span className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[var(--brand-primary)] text-[10.5px] font-bold text-[var(--primary-foreground)]" title={e.by}>
              <span aria-hidden="true">{initialsOf(e.by)}</span><span className="sr-only">by {e.by}</span>
            </span>
          )}
          <span className="hidden min-[420px]:inline-flex"><StagePill stage={e.stage} /></span>
        </span>
      </button>
    </li>
  )
}

function ListSkeleton() {
  return (
    <div className={`${CARD} flex flex-col gap-4 p-5`} aria-busy="true" aria-label="Loading changes">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3">
          <Skeleton height="12px" /><Skeleton height="14px" width={`${60 + ((i * 13) % 35)}%`} /><Skeleton width="28px" height="28px" borderRadius="999px" />
        </div>
      ))}
    </div>
  )
}

function EmptyMatch({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return (
    <div className={`${CARD} flex flex-col items-center gap-3 px-5 py-12 text-center`}>
      {/* A page of lines under a magnifier: nothing found. */}
      <svg width="96" height="80" viewBox="0 0 96 80" fill="none" aria-hidden="true">
        <rect x="14" y="8" width="52" height="64" rx="8" style={{ fill: 'var(--bg-page-alt)', stroke: 'var(--border-mid)' }} strokeWidth="1.5" />
        <path d="M24 24h32M24 34h24M24 44h28M24 54h16" style={{ stroke: 'var(--border-mid)' }} strokeWidth="2" strokeLinecap="round" />
        <circle cx="64" cy="48" r="13" style={{ fill: 'var(--bg-white)', stroke: 'var(--text-link)' }} strokeWidth="2.5" />
        <path d="m73.5 57.5 9 9" style={{ stroke: 'var(--text-link)' }} strokeWidth="3" strokeLinecap="round" />
      </svg>
      <p className="font-display m-0 text-lg font-bold text-[var(--text-primary)]">{filtered ? 'No changes match' : 'No changes yet'}</p>
      <p className="m-0 max-w-[44ch] text-sm text-[var(--text-secondary)]">
        {filtered ? 'Try a wider date range or fewer filters.' : 'Rows added to the master change log sheet show up here.'}
      </p>
      {filtered && (
        <button type="button" onClick={onClear}
          className={`mt-1 min-h-11 rounded-xl border border-[var(--border-primary)] px-4 text-sm font-semibold text-[var(--text-primary)] transition-[border-color,box-shadow] hover:border-[var(--border-mid)] hover:shadow-[var(--shadow-xs)] ${FOCUS}`}>
          Clear filters
        </button>
      )}
    </div>
  )
}

function ErrorPanel({ error, sheetId, onRetry }: { error: ApiError; sheetId: string; onRetry: () => void }) {
  const toast = useToast()
  const copy = async (s: string) => {
    try { await navigator.clipboard.writeText(s); toast.show('Email copied', { tone: 'success' }) }
    catch { toast.show('Could not copy — select the email instead', { tone: 'error' }) }
  }
  const button = `inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border-primary)] px-4 text-sm font-semibold text-[var(--text-primary)] transition-[border-color,box-shadow] hover:border-[var(--border-mid)] hover:shadow-[var(--shadow-xs)] ${FOCUS}`
  const notShared = error.code === 'not-shared'
  return (
    <section className={`${CARD} animate-slide-up flex min-w-0 flex-col gap-4 p-5 sm:p-7`} role="alert">
      <h2 className="font-display m-0 text-xl font-bold tracking-[-.015em] text-[var(--text-primary)]">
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
              <button type="button" onClick={() => void copy(error.serviceAccount!)} className={button} aria-label="Copy the service account email">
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
        <button type="button" onClick={onRetry} className={button}><RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again</button>
        {sheetId && (
          <a href={sheetUrl(sheetId)} target="_blank" rel="noreferrer" className={button}>
            Open in Google Sheets <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}
      </div>
    </section>
  )
}
