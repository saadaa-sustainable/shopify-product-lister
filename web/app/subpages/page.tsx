'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowUpRight, RefreshCw, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { useToast } from '@/components/ui/Toast'
import { initialsOf } from '@/components/Sidebar'
import { SyncPreview, shortTitle } from '@/components/subpages/SyncPreview'
import type { HistoryRow, PageDiff, PageSummary, SnapshotPush } from '@/lib/subpage-snapshots'

const CONFIRM = 'This will write to Shopify — confirm?'
const STORE = 'https://saadaa.in'
const API = '/api/shopify/subpage-snapshots'
/** vercel.json runs the nightly job at 20:30 UTC. */
const NEXT_SYNC = '2:00 AM'
const STALE_S = 36 * 3600

async function post<T>(body: object): Promise<T> {
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json()
  if (!res.ok) throw new Error(json.error || 'Request failed')
  return json as T
}

const singular = (s: string) => s.replace(/s$/i, '')

function ago(t: number | null): string {
  if (!t) return 'Not synced yet'
  const m = (Date.now() / 1000 - t) / 60
  if (m < 60) return `Synced ${Math.max(1, Math.round(m))} min ago`
  if (m < 48 * 60) return `Synced ${Math.round(m / 60)} h ago`
  return `Synced ${Math.round(m / 1440)} days ago`
}

/** "Today, 3:38 PM" / "Yesterday, 2:00 AM" / "1 Oct, 2:00 AM", in IST. */
function when(iso: string): string {
  const ist = (d: Date) => d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })
  const d = new Date(iso)
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase()
  const day = ist(d) === ist(new Date()) ? 'Today'
    : ist(d) === ist(new Date(Date.now() - 864e5)) ? 'Yesterday'
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
  return `${day}, ${time}`
}

/** Entries written before the timeline stored rows only have the change-log line. */
function rowsOf(h: SnapshotPush): HistoryRow[] {
  if (h.rows?.length) return h.rows
  return h.lines.map(l => {
    const i = l.indexOf(':')
    if (i <= 0) return { page: 'Sync', thumb: '', text: l }
    const text = l.slice(i + 1).trim().replace(/^\d+ products \(\+\d+ −\d+\)( · )?/, '')
    return { page: l.slice(0, i), thumb: '', text: text || 'Rebuilt' }
  })
}

const CARD = 'rounded-[20px] border bg-[var(--bg-white)] border-[var(--border-primary)]'
const H2 = 'font-display m-0 text-xl font-bold tracking-[-.015em]'

function Hero({ pages, onPreview, onSync, busy }: { pages: PageSummary[]; onPreview: () => void; onSync: () => void; busy: boolean }) {
  const colours = pages.reduce((a, p) => a + p.count, 0)
  const fan = pages.filter(p => p.lead).slice(0, 3)
  // Positions are % of the 440 × 390 art box, so the photos and the SVG arc share one coordinate
  // system and scale together. The arc sweeps y 56–150; the photos start below y 180.
  // The middle photo is the largest and sits on top; the outer two tilt away from it.
  const left = { cls: 'left-[10%] top-[50.3%] h-[42.6%] w-[28.2%] -rotate-[9deg]', delay: '.15s', z: 1 }
  const mid = { cls: 'left-[34.1%] top-[46.7%] h-[47.7%] w-[31.8%]', delay: '.3s', z: 2 }
  const right = { cls: 'left-[61.8%] top-[50.3%] h-[42.6%] w-[28.2%] rotate-[9deg]', delay: '.45s', z: 1 }
  const placed = fan.length === 1 ? [{ p: fan[0], s: mid }]
    : fan.length === 2 ? [{ p: fan[0], s: left }, { p: fan[1], s: right }]
    : fan.length === 3 ? [{ p: fan[1], s: left }, { p: fan[0], s: mid }, { p: fan[2], s: right }] : []

  return (
    <section className="relative flex flex-wrap overflow-hidden rounded-3xl border" style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
      <div className="box-border flex min-w-0 flex-[999_1_520px] flex-col gap-[22px] px-5 py-8 sm:px-12 sm:pb-11 sm:pt-12">
        <div className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[.14em]" style={{ color: 'var(--text-link)' }}>
          <span className="h-2 w-2 rounded-full" style={{ background: 'var(--success-mid)' }} aria-hidden="true" />
          Storefront · nightly sync
        </div>
        <h1 className="font-display m-0 text-[40px] font-bold leading-[1.02] tracking-[-.035em] sm:text-[52px]">Shop All sub-pages</h1>
        <p className="m-0 max-w-[54ch] text-base leading-[1.55] sm:text-[17px]" style={{ color: 'var(--text-secondary)' }}>
          Every category page puts its styles and colours in order by 30-day sales and live stock. Each night at {NEXT_SYNC} the
          order is refreshed from the latest numbers, so best sellers lead without anyone touching the theme.
        </p>
        <div className="mt-1 flex flex-wrap gap-3">
          <button type="button" onClick={onPreview} disabled={!pages.length}
            className="inline-flex min-h-12 items-center gap-2.5 rounded-xl px-[22px] text-[15px] font-semibold transition-[transform,opacity] active:scale-[.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
            style={{ background: 'var(--text-primary)', color: 'var(--bg-white)' }}>
            <Smartphone className="h-[18px] w-[18px]" aria-hidden="true" /> Preview tonight’s sync
          </button>
          <button type="button" onClick={onSync} disabled={busy || !pages.length}
            className="inline-flex min-h-12 items-center gap-2.5 rounded-xl px-[22px] text-[15px] font-semibold transition-[transform,background-color] hover:bg-[var(--brand-hover)] active:scale-[.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
            style={{ background: 'var(--brand-primary)', color: 'var(--primary-foreground)' }}>
            <RefreshCw className={busy ? 'spin h-[18px] w-[18px]' : 'h-[18px] w-[18px]'} aria-hidden="true" /> Sync now
          </button>
        </div>
        <dl className="mt-2.5 grid grid-cols-3 border-t pt-[22px]" style={{ borderColor: 'var(--border-soft)' }}>
          {[
            [String(pages.length), 'pages live'],
            [colours.toLocaleString('en-IN'), 'colours ranked'],
            [NEXT_SYNC, 'next sync, tonight'],
          ].map(([v, l], i) => (
            <div key={l} className="flex min-w-0 flex-col-reverse gap-1" style={i ? { paddingLeft: 20, borderLeft: '1px solid var(--border-soft)' } : undefined}>
              <dt className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>{l}</dt>
              <dd className="font-display m-0 text-2xl font-bold tracking-[-.02em] sm:text-[30px]">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* A lookbook fan of tonight's leaders under the night-arc of the sync. */}
      <div className="flex min-w-0 flex-[1_1_420px] flex-col items-center justify-center gap-4 border-t px-4 py-8 sm:border-l sm:border-t-0"
        style={{ background: 'var(--bg-page-alt)', borderColor: 'var(--border-soft)' }}>
        <div className="relative w-full max-w-[440px]" style={{ aspectRatio: '440 / 390' }}>
          {/* Circle centre (220, 316), r 260: ends at (20,150) / (420,150), top at y 56, dot at (330, 80). */}
          <svg viewBox="0 0 440 390" className="absolute inset-0 h-full w-full" fill="none" aria-hidden="true">
            <path d="M20 150 A260 260 0 0 1 420 150" style={{ stroke: 'var(--border-mid)' }} strokeWidth="1.5" strokeDasharray="4 6" />
            <path className="sp-arc" d="M20 150 A260 260 0 0 1 330 80.4" style={{ stroke: 'var(--brand-hover)' }} strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="330" cy="80.4" r="7" style={{ fill: 'var(--brand-primary)', stroke: 'var(--text-primary)' }} strokeWidth="1.5" />
            <text x="343" y="66" fontSize="13" fontWeight="600" className="font-display" style={{ fill: 'var(--text-primary)' }}>{NEXT_SYNC}</text>
            <text x="20" y="171" fontSize="11" style={{ fill: 'var(--text-tertiary)' }}>sales · 30 days</text>
            <text x="420" y="171" fontSize="11" textAnchor="end" style={{ fill: 'var(--text-tertiary)' }}>live stock</text>
          </svg>
          {placed.map(({ p, s }) => (
            <div key={p.source} className={`sp-rise absolute overflow-hidden rounded-[14px] border-4 ${s.cls}`}
              style={{ borderColor: 'var(--bg-white)', boxShadow: 'var(--shadow-lg)', animationDelay: s.delay, zIndex: s.z }}>
              <img src={p.lead!.img} alt={`${p.lead!.colour} ${p.lead!.style}`} className="block h-full w-full object-cover" />
            </div>
          ))}
        </div>
        <ul className="m-0 flex max-w-full list-none flex-wrap justify-center gap-2 p-0">
          {fan.map(p => (
            <li key={p.source} className="max-w-full truncate rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
              No. 1 {singular(shortTitle(p.title))} · {p.lead!.colour}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function PageCard({ p, diff, checking, onPreview, index }: { p: PageSummary; diff: PageDiff | undefined; checking: boolean; onPreview: () => void; index: number }) {
  const stale = !p.t || Date.now() / 1000 - p.t > STALE_S
  const links = [
    { label: 'All · asks gender', handle: p.source, aria: `Open ${p.title} on the store` },
    { label: 'Men', handle: p.men, aria: `Open ${p.title} for men on the store` },
    { label: 'Women', handle: p.women, aria: `Open ${p.title} for women on the store` },
  ].filter(l => l.handle)
  const tonight = diff?.tonight ?? (checking ? 'Checking tonight’s order…' : 'Tonight’s order not checked')
  const tone = diff?.error ? 'var(--error-text)' : diff && !diff.tonight.endsWith('unchanged') ? 'var(--warning-text)' : 'var(--text-tertiary)'

  return (
    <article className={`sp-rise flex min-w-0 flex-col overflow-hidden ${CARD} transition-[border-color,box-shadow] duration-200 hover:border-[var(--border-mid)] hover:shadow-[var(--shadow-md)]`}
      style={{ animationDelay: `${0.05 * index}s` }}>
      <div className="relative grid h-[168px] grid-cols-4 gap-0.5" style={{ background: 'var(--bg-muted)' }}>
        {p.photos.map((ph, i) => <img key={i} src={ph.img} alt={ph.colour} loading="lazy" className="block h-full w-full min-w-0 object-cover" />)}
        <span className="absolute left-3 top-3 rounded-full px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[.12em]" style={{ background: 'rgba(255,255,255,.94)', color: '#1A1712' }}>
          {shortTitle(p.title)}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-3.5 px-[22px] pb-[22px] pt-5">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="font-display m-0 truncate text-[21px] font-bold tracking-[-.015em]">{p.title}</h3>
          <span className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>
            {p.count.toLocaleString('en-IN')} colours · Women {p.womenCount} · Men {p.menCount}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {links.map(l => (
            <a key={l.label} href={`${STORE}/collections/${l.handle}`} target="_blank" rel="noreferrer" aria-label={l.aria}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-semibold transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--brand-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              style={{ borderColor: 'var(--border-primary)', color: 'var(--text-primary)' }}>
              {l.label} <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between gap-3 border-t pt-3.5" style={{ borderColor: 'var(--border-soft)' }}>
          <div className="flex min-w-0 flex-col gap-[3px]">
            <span className="inline-flex items-center gap-[7px] text-[13px] font-semibold">
              <span className="h-[7px] w-[7px] flex-none rounded-full" style={{ background: stale ? 'var(--warning-mid)' : 'var(--success-mid)' }} aria-hidden="true" />
              {ago(p.t)}
            </span>
            <span className="text-[13px]" style={{ color: tone }}>{tonight}</span>
          </div>
          <button type="button" onClick={onPreview} aria-label={`Preview tonight’s sync for ${p.title}`}
            className="inline-flex min-h-11 flex-none items-center rounded-[10px] px-3.5 text-[13px] font-semibold transition-colors hover:bg-[var(--bg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            style={{ background: 'var(--bg-page-alt)', color: 'var(--text-primary)' }}>Preview</button>
        </div>
      </div>
    </article>
  )
}

const RULES = [
  'Styles are ranked first, then the colours inside each style.',
  'Each style shows its top 4 colours; the rest sit behind View All.',
  `Stock refreshes live on every visit; sales refresh at the ${NEXT_SYNC} sync.`,
  'A sync that would empty a page or drop more than half its colours is refused.',
]

function HowItWorks() {
  return (
    <section className={`box-border flex min-w-0 flex-[1_1_360px] flex-col gap-[18px] p-[26px] ${CARD}`}>
      <h2 className={H2}>How the order is decided</h2>
      <div className="flex flex-col gap-2">
        <div className="flex h-3.5 overflow-hidden rounded-full" aria-hidden="true">
          <span className="flex-[7]" style={{ background: 'var(--brand-hover)' }} />
          <span className="flex-[3]" style={{ background: 'var(--text-primary)' }} />
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 text-[13px]">
          <span><b>70%</b> units sold, last 30 days</span>
          <span><b>30%</b> stock right now</span>
        </div>
      </div>
      <ol className="m-0 flex list-none flex-col gap-3 p-0 text-sm leading-normal" style={{ color: 'var(--text-secondary)' }}>
        {RULES.map((r, i) => (
          <li key={i} className="flex gap-2.5">
            <span className="inline-flex h-[22px] w-[22px] flex-none items-center justify-center rounded-md text-xs font-bold" style={{ background: 'var(--brand-tint)', color: 'var(--text-link)' }}>{i + 1}</span>
            {r}
          </li>
        ))}
      </ol>
    </section>
  )
}

function HistoryTimeline({ history, pages }: { history: SnapshotPush[]; pages: number }) {
  const [all, setAll] = useState(false)
  const shown = all ? history : history.slice(0, 5)
  return (
    <section className={`box-border flex min-w-0 flex-[999_1_560px] flex-col gap-5 p-[26px] ${CARD}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className={H2}>Sync history</h2>
        <span className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>Every sync that wrote to the store</span>
      </div>
      <ol className="m-0 flex list-none flex-col p-0">
        <li className="flex gap-4">
          <div className="flex flex-col items-center" aria-hidden="true">
            <span className="h-3.5 w-3.5 flex-none rounded-full border-2 border-dashed" style={{ borderColor: 'var(--border-mid)', background: 'var(--bg-white)' }} />
            <span className="min-h-6 w-0.5 flex-1" style={{ background: 'var(--border-soft)' }} />
          </div>
          <div className="flex min-w-0 flex-col gap-1 pb-[22px]">
            <span className="text-sm font-semibold">Tonight, {NEXT_SYNC} · Nightly job</span>
            <span className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>Scheduled · all {pages} page{pages === 1 ? '' : 's'}</span>
          </div>
        </li>
        {shown.map((h, i) => {
          const nightly = h.user === 'Nightly job'
          const last = i === shown.length - 1
          return (
            <li key={h.id} className="flex gap-4">
              <div className="flex flex-col items-center" aria-hidden="true">
                <span className="box-border h-3.5 w-3.5 flex-none rounded-full border-2" style={{ background: 'var(--brand-primary)', borderColor: 'var(--text-primary)' }} />
                {!last && <span className="min-h-6 w-0.5 flex-1" style={{ background: 'var(--border-soft)' }} />}
              </div>
              <div className={`flex min-w-0 flex-1 flex-col gap-3 ${last ? '' : 'pb-6'}`}>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full text-[11px] font-bold" style={{ background: 'var(--brand-primary)', color: 'var(--primary-foreground)' }} aria-hidden="true">
                    {initialsOf(h.user)}
                  </span>
                  <span className="min-w-0 text-sm font-semibold">{when(h.ts)} · {h.user}{nightly ? '' : ' · Sync now'}</span>
                  {h.written > 0 && <span className="rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>{h.written} page{h.written === 1 ? '' : 's'} written</span>}
                  {h.failed > 0 && <span className="rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>{h.failed} refused</span>}
                </div>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {rowsOf(h).map((r, k) => (
                    <li key={k} className="flex min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5" style={{ background: 'var(--bg-page-alt)', borderColor: 'var(--border-soft)' }}>
                      {r.thumb
                        ? <img src={r.thumb} alt="" loading="lazy" className="h-11 w-[34px] flex-none rounded-md object-cover" />
                        : <span className="h-11 w-[34px] flex-none rounded-md" style={{ background: 'var(--bg-muted)' }} aria-hidden="true" />}
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-[13px] font-semibold">{r.page}</span>
                        <span className="text-[13px] [overflow-wrap:anywhere]" style={{ color: 'var(--text-secondary)' }}>{r.text}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          )
        })}
      </ol>
      {history.length > 5 && (
        <button type="button" onClick={() => setAll(v => !v)} className="min-h-11 self-start rounded-lg px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" style={{ color: 'var(--text-link)' }}>
          {all ? 'Show fewer' : `Show ${history.length - 5} older`}
        </button>
      )}
    </section>
  )
}

export default function SubpagesPage() {
  const toast = useToast()
  const [pages, setPages] = useState<PageSummary[]>([])
  const [history, setHistory] = useState<SnapshotPush[]>([])
  const [loading, setLoading] = useState(true)
  const [diffs, setDiffs] = useState<PageDiff[] | null>(null)
  const [previewError, setPreviewError] = useState('')
  const [checking, setChecking] = useState(false)
  /** false = closed; null = open on the first page; a handle = open on that page. */
  const [previewOf, setPreviewOf] = useState<string | null | false>(false)
  const [asking, setAsking] = useState(false)
  const [syncing, setSyncing] = useState(false)

  /** Tonight's rebuild, read-only — fills each card's "Tonight" line and backs the preview. */
  const check = useCallback(async () => {
    setChecking(true); setPreviewError(''); setDiffs(null)
    try {
      setDiffs((await post<{ diffs: PageDiff[] }>({ action: 'preview' })).diffs)
    } catch (e) {
      setPreviewError(e instanceof Error ? e.message : 'Could not check tonight’s order')
    } finally { setChecking(false) }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const d = await post<{ pages: PageSummary[]; history: SnapshotPush[] }>({ action: 'status' })
      setPages(d.pages)
      setHistory(d.history)
      if (d.pages.length) void check()
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not read the sub-pages', { tone: 'error' })
    } finally { setLoading(false) }
  }, [toast, check])

  useEffect(() => { void load() }, [load])

  const sync = async () => {
    setSyncing(true)
    try {
      const d = await post<{ written: string[] }>({ action: 'publish' })
      toast.show(d.written.length ? `${d.written.length} page${d.written.length === 1 ? '' : 's'} synced` : 'Every page was already up to date', { tone: 'success' })
    } catch (e) {
      // A refused page still lets the others publish, so reload either way.
      toast.show(e instanceof Error ? e.message : 'Sync failed', { tone: 'error' })
    } finally {
      setSyncing(false); setAsking(false); setPreviewOf(false)
      void load()
    }
  }

  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-10">
      <Hero pages={pages} busy={syncing} onPreview={() => setPreviewOf(null)} onSync={() => setAsking(true)} />

      <section className="flex flex-col gap-[18px]">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="font-display m-0 text-[26px] font-bold tracking-[-.02em]">Live pages</h2>
          <span className="text-sm" style={{ color: 'var(--text-tertiary)' }}>A new category appears here as soon as its page goes live.</span>
        </div>
        {loading && !pages.length && <div className="py-10 text-center"><Spinner /></div>}
        {!loading && !pages.length && (
          <EmptyState title="No sub-pages yet" hint="A category page shows up here once its template is live on the theme." />
        )}
        {previewError && !checking && (
          <p className="text-[13px]" style={{ color: 'var(--error-text)' }}>Could not check tonight’s order: {previewError}</p>
        )}
        {pages.length > 0 && (
          <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 1fr))' }}>
            {pages.map((p, i) => (
              <PageCard key={p.source} p={p} index={i} checking={checking}
                diff={diffs?.find(d => d.page.source === p.source)} onPreview={() => setPreviewOf(p.source)} />
            ))}
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <HowItWorks />
        <HistoryTimeline history={history} pages={pages.length} />
      </div>

      <SyncPreview open={previewOf !== false} onClose={() => setPreviewOf(false)} diffs={diffs} error={previewError}
        initialPage={previewOf || null} onSync={() => setAsking(true)} />

      <Modal open={asking} onClose={() => !syncing && setAsking(false)} title="Sync every sub-page now">
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Rebuilds each page from the live catalogue and writes the changed ones to the live theme — the same thing the nightly job does at {NEXT_SYNC}.
        </p>
        <p className="mt-3 text-sm font-bold" style={{ color: 'var(--warning-text)' }}>{CONFIRM}</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setAsking(false)} disabled={syncing}>Cancel</Button>
          <Button size="sm" className="min-h-11" loading={syncing} disabled={syncing} onClick={() => void sync()}>Confirm</Button>
        </div>
      </Modal>
    </div>
  )
}
