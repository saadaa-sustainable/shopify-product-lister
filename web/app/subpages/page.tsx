'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowUpRight, ChevronRight, Layers, RefreshCw, Smartphone } from 'lucide-react'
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
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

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

const CARD = 'rounded-2xl border bg-[var(--bg-white)] border-[var(--border-primary)]'
/** Every section heading on the page uses this one size. */
const H2 = 'font-display m-0 text-[21px] font-bold leading-tight tracking-[-.015em]'
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

// ── Hero ─────────────────────────────────────────────────────────────────────────────────────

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
  const stats: [string, string][] = [
    [String(pages.length), 'pages live'],
    [colours.toLocaleString('en-IN'), 'colours ranked'],
    [NEXT_SYNC, 'next sync'],
  ]
  const btn = `inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-semibold transition-[transform,background-color,opacity] active:scale-[.98] disabled:opacity-50 @min-[480px]:w-auto ${FOCUS} focus-visible:ring-offset-2`

  return (
    <section className={`grid overflow-hidden ${CARD} @min-[768px]:grid-cols-[minmax(0,1fr)_300px] @min-[1100px]:grid-cols-[minmax(0,1fr)_340px]`}>
      <div className="flex min-w-0 flex-col justify-center gap-4 p-5 @min-[768px]:p-7">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[.14em]" style={{ color: 'var(--text-link)' }}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--success-mid)' }} aria-hidden="true" />
            Storefront · nightly sync
          </div>
          <h1 className="font-display m-0 text-[30px] font-bold leading-[1.05] tracking-[-.03em] @min-[768px]:text-[34px]">Shop All sub-pages</h1>
          <p className="m-0 text-[15px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
            Category pages ranked by 30-day sales and live stock — refreshed every night at {NEXT_SYNC}.
          </p>
        </div>
        <div className="flex flex-col gap-2 @min-[480px]:flex-row">
          <button type="button" onClick={onPreview} disabled={!pages.length} className={btn}
            style={{ background: 'var(--text-primary)', color: 'var(--bg-white)' }}>
            <Smartphone className="h-4 w-4" aria-hidden="true" /> Preview tonight’s sync
          </button>
          <button type="button" onClick={onSync} disabled={busy || !pages.length} className={`${btn} hover:bg-[var(--brand-hover)]`}
            style={{ background: 'var(--brand-primary)', color: 'var(--primary-foreground)' }}>
            <RefreshCw className={busy ? 'spin h-4 w-4' : 'h-4 w-4'} aria-hidden="true" /> Sync now
          </button>
        </div>
        <dl className="m-0 grid grid-cols-1 border-t pt-3 @min-[480px]:flex @min-[480px]:flex-wrap @min-[480px]:items-baseline" style={{ borderColor: 'var(--border-soft)' }}>
          {stats.map(([v, l], i) => (
            <div key={l} className={`flex items-baseline justify-between gap-2 py-1.5 @min-[480px]:justify-start @min-[480px]:py-0 @min-[480px]:pr-5 ${i ? 'border-t @min-[480px]:border-l @min-[480px]:border-t-0 @min-[480px]:pl-5' : ''}`}
              style={{ borderColor: 'var(--border-soft)' }}>
              <dt className="text-xs" style={{ color: 'var(--text-tertiary)' }}>{l}</dt>
              <dd className="font-display m-0 text-[21px] font-bold tracking-[-.02em] @min-[480px]:order-first">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Accent: a small fan of tonight's leaders under the night-arc of the sync. Hidden on narrow
          screens. Its content is absolutely placed, so the hero's height always comes from the text
          column (~250px) and the art scales into it — no empty band under either side. */}
      <div className="relative hidden min-w-0 border-l @min-[768px]:block" style={{ background: 'var(--bg-page-alt)', borderColor: 'var(--border-soft)' }}>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-3 py-3">
          <div className="relative h-[calc(100%-30px)] max-w-full flex-none" style={{ aspectRatio: '440 / 390' }}>
            {/* Circle centre (220, 316), r 260: ends at (20,150) / (420,150), top at y 56, dot at (330, 80). */}
            <svg viewBox="0 0 440 390" className="absolute inset-0 h-full w-full" fill="none" aria-hidden="true">
              <path d="M20 150 A260 260 0 0 1 420 150" style={{ stroke: 'var(--border-mid)' }} strokeWidth="2" strokeDasharray="5 8" />
              <path className="sp-arc" d="M20 150 A260 260 0 0 1 330 80.4" style={{ stroke: 'var(--brand-hover)' }} strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="330" cy="80.4" r="9" style={{ fill: 'var(--brand-primary)', stroke: 'var(--text-primary)' }} strokeWidth="2" />
              <text x="345" y="62" fontSize="20" fontWeight="600" className="font-display" style={{ fill: 'var(--text-primary)' }}>{NEXT_SYNC}</text>
              <text x="20" y="174" fontSize="17" style={{ fill: 'var(--text-tertiary)' }}>sales · 30 days</text>
              <text x="420" y="174" fontSize="17" textAnchor="end" style={{ fill: 'var(--text-tertiary)' }}>live stock</text>
            </svg>
            {placed.map(({ p, s }) => (
              <div key={p.source} className={`sp-rise absolute overflow-hidden rounded-lg border-[3px] ${s.cls}`}
                style={{ borderColor: 'var(--bg-white)', boxShadow: 'var(--shadow-md)', animationDelay: s.delay, zIndex: s.z }}>
                <img src={p.lead!.img} alt={`${p.lead!.colour} ${p.lead!.style}`} className="block h-full w-full object-cover" />
              </div>
            ))}
          </div>
          {/* One row, never wraps. The 20px side padding is what the mask fades, so chips that fit are
              untouched and an overflowing row scrolls with soft edges. */}
          <div className="sp-noscroll max-w-full flex-none overflow-x-auto px-5 [mask-image:linear-gradient(to_right,transparent,#000_20px,#000_calc(100%-20px),transparent)]">
            <ul className="m-0 flex w-max list-none gap-1.5 p-0">
              {fan.map(p => (
                <li key={p.source} className="whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                  style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
                  No. 1 {singular(shortTitle(p.title))} · {p.lead!.colour}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}

// ── Page cards ───────────────────────────────────────────────────────────────────────────────

/** Something changes on this page tonight (or the sync is refused) — the footer line turns amber. */
const changesTonight = (d: PageDiff | undefined) => !!d && (!!d.error || d.genders.some(g => g.moves.length || g.reordered))

function PageCard({ p, diff, checking, onPreview, index }: { p: PageSummary; diff: PageDiff | undefined; checking: boolean; onPreview: () => void; index: number }) {
  const stale = !p.t || Date.now() / 1000 - p.t > STALE_S
  const links = [
    { label: 'All', handle: p.source, aria: `Open ${p.title}, all genders`, title: 'Asks shoppers to pick Women or Men' },
    { label: 'Men', handle: p.men, aria: `Open ${p.title}, Men`, title: undefined },
    { label: 'Women', handle: p.women, aria: `Open ${p.title}, Women`, title: undefined },
  ].filter(l => l.handle)
  const changes = changesTonight(diff)
  const tonight = diff?.tonight ?? (checking ? 'Checking tonight’s order…' : 'Tonight’s order not checked')
  const tone = diff?.error ? 'var(--error-text)' : changes ? 'var(--warning-text)' : 'var(--text-tertiary)'

  return (
    <article className={`sp-rise flex min-w-0 flex-col overflow-hidden ${CARD} transition-[border-color,box-shadow] duration-200 hover:border-[var(--border-mid)] hover:shadow-[var(--shadow-md)]`}
      style={{ animationDelay: `${0.05 * index}s` }}>
      <div className="relative grid h-[148px] grid-cols-4 gap-0.5" style={{ background: 'var(--bg-muted)' }}>
        {/* Product photos are never overlaid. */}
        {p.photos.map((ph, i) => <img key={i} src={ph.img} alt={ph.colour} loading="lazy" className="block h-full w-full min-w-0 object-cover" />)}
      </div>
      <div className="flex flex-col gap-3 px-5 pb-4 pt-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="font-display m-0 truncate text-lg font-bold tracking-[-.015em]">{p.title}</h3>
          <span className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>
            {p.count.toLocaleString('en-IN')} colours · Women {p.womenCount} · Men {p.menCount}
          </span>
        </div>
        <div role="group" aria-label={`Open ${p.title} on the store`} className="-my-3 flex min-w-0 flex-wrap items-baseline gap-x-1 text-sm">
          <span style={{ color: 'var(--text-tertiary)' }}>Open:</span>
          {links.map((l, i) => (
            <span key={l.label} className="inline-flex items-baseline gap-x-1">
              {i > 0 && <span aria-hidden="true" style={{ color: 'var(--text-tertiary)' }}>·</span>}
              {/* 12px above and below the 20px line = a 44px touch target */}
              <a href={`${STORE}/collections/${l.handle}`} target="_blank" rel="noreferrer" aria-label={l.aria} title={l.title}
                className={`inline-flex items-baseline gap-0.5 rounded px-1 py-3 font-medium underline-offset-4 hover:underline ${FOCUS}`}
                style={{ color: 'var(--text-link)' }}>
                {l.label}<ArrowUpRight className="h-3 w-3 flex-none self-center" aria-hidden="true" />
              </a>
            </span>
          ))}
        </div>
      </div>
      <button type="button" onClick={onPreview} aria-label={`Preview tonight’s sync for ${p.title}`}
        className={`mt-auto flex min-h-12 items-center justify-between gap-3 border-t px-5 text-left text-[13px] transition-colors hover:bg-[var(--bg-page-alt)] ${FOCUS} focus-visible:ring-inset`}
        style={{ borderColor: 'var(--border-soft)' }}>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="h-1.5 w-1.5 flex-none rounded-full" style={{ background: stale ? 'var(--warning-mid)' : 'var(--success-mid)' }} aria-hidden="true" />
          <span className="min-w-0" style={{ color: 'var(--text-tertiary)' }}>
            {ago(p.t)} · <span style={{ color: tone, fontWeight: changes ? 600 : undefined }}>{tonight}</span>
          </span>
        </span>
        <span className="inline-flex flex-none items-center gap-0.5 font-semibold" style={{ color: 'var(--text-link)' }}>
          Preview <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </button>
    </article>
  )
}

// ── How it works ─────────────────────────────────────────────────────────────────────────────

/** The engine's real rules (assets/saw3.js in the theme): which colours appear, how they are scored, when numbers refresh. */
const RULES: { title: string; body: string }[] = [
  { title: 'Which colours appear', body: 'Only the product types listed in the page’s collection, active products only. A colour is shown only while more than 40% of its sizes are in stock — once 60% or more of its sizes sell out it drops off, and a fully sold-out colour never shows.' },
  { title: 'The score', body: 'Every style and every colour gets a score out of 1: 70% from units sold in the last 30 days and 30% from units in stock right now. Each part is measured against the best in the same group, so the top seller scores the full 0.7 for sales and the deepest stock the full 0.3 for stock.' },
  { title: 'Styles first', body: 'A style’s score uses the total sales and total stock of all its colours, so styles are ordered top to bottom by that score.' },
  { title: 'Then colours', body: 'Inside each style, colours are ordered by their own score against the other colours of that style. The top 4 show on the page; the rest open with View All.' },
  { title: 'Women / Men', body: 'The Women and Men pages show only that gender’s products and are ranked on their own. The all-gender page asks the shopper first; Tops, Dresses and Jackets have one gender, so they open on it directly.' },
  { title: 'When numbers refresh', body: `Stock refreshes live on every visit. The 30-day sales figures refresh in the ${NEXT_SYNC} nightly sync (or Sync now), which is when the order can change.` },
  { title: 'Safety check', body: 'A sync that would leave a page empty, or remove more than half of its colours, is refused for that page and the live page stays as it was.' },
]

function HowItWorks() {
  return (
    <section className={`flex min-w-0 flex-col gap-4 p-5 @min-[768px]:p-6 ${CARD}`}>
      <h2 className={H2}>How the order is decided</h2>
      <div className="flex flex-col gap-2">
        <div className="flex h-3 overflow-hidden rounded-full" aria-hidden="true">
          <span className="flex-[7]" style={{ background: 'var(--brand-hover)' }} />
          <span className="flex-[3]" style={{ background: 'var(--text-primary)' }} />
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 text-[13px]">
          <span><b>70%</b> units sold, last 30 days</span>
          <span><b>30%</b> stock right now</span>
        </div>
      </div>
      <div className="rounded-xl border px-4 py-3 text-[13px] leading-relaxed" style={{ background: 'var(--bg-page-alt)', borderColor: 'var(--border-soft)', color: 'var(--text-secondary)' }}>
        <div className="font-mono text-[12.5px]" style={{ color: 'var(--text-primary)' }}>score = 0.7 × sales ÷ best sales + 0.3 × stock ÷ best stock</div>
        <div className="mt-1.5">Example: a colour sold 40 in 30 days (best in its style sold 50) and has 100 in stock (deepest has 400) → 0.7 × 0.8 + 0.3 × 0.25 = <b style={{ color: 'var(--text-primary)' }}>0.64</b>. A colour that sold 50 but has 40 left scores 0.7 + 0.03 = <b style={{ color: 'var(--text-primary)' }}>0.73</b> and sits above it.</div>
      </div>
      <ol className="m-0 flex list-none flex-col gap-3 p-0 text-sm leading-normal" style={{ color: 'var(--text-secondary)' }}>
        {RULES.map((r, i) => (
          <li key={r.title} className="flex gap-2.5">
            <span className="inline-flex h-[22px] w-[22px] flex-none items-center justify-center rounded-md text-xs font-bold" style={{ background: 'var(--brand-tint)', color: 'var(--text-link)' }}>{i + 1}</span>
            <span className="min-w-0"><b className="font-semibold" style={{ color: 'var(--text-primary)' }}>{r.title}.</b> {r.body}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

// ── History ──────────────────────────────────────────────────────────────────────────────────

/** Long sentences clamp to two lines with a "Show details" toggle. */
function HistoryLine({ r }: { r: HistoryRow }) {
  const [open, setOpen] = useState(false)
  const long = r.text.length > 110
  return (
    <li className="flex min-w-0 items-start gap-3 rounded-xl border px-3 py-2.5" style={{ background: 'var(--bg-page-alt)', borderColor: 'var(--border-soft)' }}>
      {r.thumb
        ? <img src={r.thumb} alt="" loading="lazy" className="h-11 w-[34px] flex-none rounded-md object-cover" />
        : (
          <span className="inline-flex h-11 w-[34px] flex-none items-center justify-center rounded-md" style={{ background: 'var(--brand-tint)', color: 'var(--text-link)' }} aria-hidden="true">
            <Layers className="h-4 w-4" />
          </span>
        )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[13px] font-semibold">{r.page}</span>
        <span className={`text-[13px] [overflow-wrap:anywhere] ${long && !open ? 'line-clamp-2' : ''}`} style={{ color: 'var(--text-secondary)' }}>{r.text}</span>
        {long && (
          <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open}
            className={`-my-2 min-h-11 self-start text-xs font-semibold ${FOCUS}`} style={{ color: 'var(--text-link)' }}>
            {open ? 'Hide details' : 'Show details'}
          </button>
        )}
      </div>
    </li>
  )
}

function HistoryTimeline({ history, pages }: { history: SnapshotPush[]; pages: number }) {
  const [all, setAll] = useState(false)
  const shown = all ? history : history.slice(0, 5)
  const avatar = 'inline-flex h-6 w-6 flex-none items-center justify-center rounded-full text-[10px] font-bold @min-[480px]:h-7 @min-[480px]:w-7 @min-[480px]:text-[11px]'
  return (
    <section className={`flex min-w-0 flex-col gap-4 p-5 @min-[768px]:p-6 ${CARD}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className={H2}>Sync history</h2>
        <span className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>Every sync that wrote to the store</span>
      </div>
      <ol className="m-0 flex list-none flex-col p-0">
        <li className="flex gap-3 @min-[480px]:gap-4">
          <div className="flex flex-col items-center" aria-hidden="true">
            <span className="h-3.5 w-3.5 flex-none rounded-full border-2 border-dashed" style={{ borderColor: 'var(--border-mid)', background: 'var(--bg-white)' }} />
            <span className="min-h-6 w-0.5 flex-1" style={{ background: 'var(--border-soft)' }} />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 pb-5">
            <span className="text-sm font-semibold">Tonight, {NEXT_SYNC} · Nightly job</span>
            <span className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>Scheduled · all {plural(pages, 'page')}</span>
          </div>
        </li>
        {shown.map((h, i) => {
          const last = i === shown.length - 1
          return (
            <li key={h.id} className="flex gap-3 @min-[480px]:gap-4">
              <div className="flex flex-col items-center" aria-hidden="true">
                <span className="box-border h-3.5 w-3.5 flex-none rounded-full border-2" style={{ background: 'var(--brand-primary)', borderColor: 'var(--text-primary)' }} />
                {!last && <span className="min-h-6 w-0.5 flex-1" style={{ background: 'var(--border-soft)' }} />}
              </div>
              <div className={`flex min-w-0 flex-1 flex-col gap-2.5 ${last ? '' : 'pb-5'}`}>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
                  <span className={avatar} style={{ background: 'var(--brand-primary)', color: 'var(--primary-foreground)' }} aria-hidden="true">{initialsOf(h.user)}</span>
                  <span className="min-w-0 text-sm font-semibold">{when(h.ts)} · {h.user}{h.user === 'Nightly job' ? '' : ' · Sync now'}</span>
                  {h.written > 0 && <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>{plural(h.written, 'page')} written</span>}
                  {h.failed > 0 && <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>{h.failed} refused</span>}
                </div>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {(h.rows ?? []).map((r, k) => <HistoryLine key={k} r={r} />)}
                </ul>
              </div>
            </li>
          )
        })}
      </ol>
      {history.length > 5 && (
        <button type="button" onClick={() => setAll(v => !v)} className={`min-h-11 self-start rounded-lg px-2 text-sm font-semibold ${FOCUS}`} style={{ color: 'var(--text-link)' }}>
          {all ? 'Show fewer' : `Show ${history.length - 5} older`}
        </button>
      )}
    </section>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────────────────────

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
      toast.show(d.written.length ? `${plural(d.written.length, 'page')} synced` : 'Every page was already up to date', { tone: 'success' })
    } catch (e) {
      // A refused page still lets the others publish, so reload either way.
      toast.show(e instanceof Error ? e.message : 'Sync failed', { tone: 'error' })
    } finally {
      setSyncing(false); setAsking(false); setPreviewOf(false)
      void load()
    }
  }

  return (
    <div data-subpages-layout className="@container mx-auto flex w-full min-w-0 max-w-[1240px] flex-col gap-7 @min-[768px]:gap-8">
      <Hero pages={pages} busy={syncing} onPreview={() => setPreviewOf(null)} onSync={() => setAsking(true)} />

      <section className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className={H2}>Live pages</h2>
          <span className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>A new category appears here as soon as its page goes live.</span>
        </div>
        {loading && !pages.length && <div className="py-10 text-center"><Spinner /></div>}
        {!loading && !pages.length && (
          <EmptyState title="No sub-pages yet" hint="A category page shows up here once its template is live on the theme." />
        )}
        {previewError && !checking && (
          <p className="text-[13px]" style={{ color: 'var(--error-text)' }}>Could not check tonight’s order: {previewError}</p>
        )}
        {pages.length > 0 && (
          <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))' }}>
            {pages.map((p, i) => (
              <PageCard key={p.source} p={p} index={i} checking={checking}
                diff={diffs?.find(d => d.page.source === p.source)} onPreview={() => setPreviewOf(p.source)} />
            ))}
          </div>
        )}
      </section>

      <div className="grid min-w-0 items-start gap-5 @min-[1100px]:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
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
