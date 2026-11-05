'use client'

import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X, AlertTriangle, ChevronDown } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { cn } from '@/lib/utils'
import { shortTitle } from '@/lib/subpage-text'
import type { Card, CategoryMove, Gender, GenderDiff, PageDiff, RowView, StyleChange } from '@/lib/subpage-snapshots'

/** "Preview tonight's sync". The change is the hero: per style, the colours live now above the
 *  colours after tonight, joined old slot → new slot. Then why, the style order, and — secondary —
 *  the page itself on a storefront phone. When nothing moves: one phone and a calm "No change
 *  tonight". Nothing is written. */

const GENDER_LABEL: Record<Gender, string> = { women: 'Women', men: 'Men' }
const rupees = (n: number) => Math.round(n).toLocaleString('en-IN')

/* The phone depicts the storefront, so its interior keeps the storefront's light palette in both
   app themes. */
const SF = { ink: '#1A1712', mute: '#6F6654', line: '#F0EDE6', cream: '#FBF8F1', sand: '#F4F0E5', star: '#E8A020', off: '#F5D21F', red: '#86131A' }

function StoreCard({ c, after, eager }: { c: Card; after: boolean; eager: boolean }) {
  const moved = after && !!c.move
  return (
    <div className="min-w-0 pb-3" style={{ background: '#fff' }}>
      <div className={cn('relative overflow-hidden', moved && 'sp-moved', moved && (c.move! > 0 ? 'sp-moved-up' : 'sp-moved-down'))}
        style={{ aspectRatio: '3 / 4', background: SF.sand }}>
        {c.img && <img src={c.img} alt={c.colour} loading={eager ? 'eager' : 'lazy'} className="block h-full w-full object-cover" />}
        {moved && (
          <span className="absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: SF.off, color: SF.ink }}>
            {c.move! > 0 ? `↑ ${c.move}` : `↓ ${-c.move!}`}
          </span>
        )}
        {after && c.fresh && (
          <span className="absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: SF.off, color: SF.ink }}>New</span>
        )}
        <div className="absolute inset-x-0 bottom-0 flex min-w-0 justify-between gap-1 px-[8px] pb-1.5 pt-[18px] text-[9px] uppercase tracking-[.04em] text-white"
          style={{ background: 'linear-gradient(transparent, rgba(0,0,0,.45))' }}>
          <span className="min-w-0 truncate">{c.colour}</span><span className="flex-none">{c.sizes}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 px-[8px] pb-0.5 pt-[8px] text-[11px]" style={{ color: SF.ink }}>
        <b className="whitespace-nowrap">₹ {rupees(c.price)}</b>
        {c.mrp > c.price && <s className="whitespace-nowrap text-[9px]" style={{ color: '#8A8273' }}>₹{rupees(c.mrp)}</s>}
        {c.off > 0 && <span className="whitespace-nowrap px-1 py-px text-[8px] font-semibold" style={{ background: SF.off }}>{c.off}% OFF</span>}
      </div>
      <div className="px-[8px] text-[10px]" style={{ color: SF.mute }}>
        {c.rating > 0
          ? <><span style={{ color: SF.star }} aria-hidden="true">★★★★★</span> {c.rating.toFixed(1)}{c.count > 0 && ` (${c.count})`}</>
          : 'New'}
      </div>
    </div>
  )
}

function Phone({ rows, gender, after, empty }: { rows: RowView[]; gender: Gender; after: boolean; empty: string }) {
  return (
    <div className="sp-phone box-border rounded-[44px] p-3" style={{ background: '#1A1712', boxShadow: 'var(--shadow-lg)' }}>
      <div className="relative h-full w-full overflow-hidden rounded-[34px]" style={{ background: '#fff', color: SF.ink }}>
        <div className="sp-noscroll absolute inset-0 overflow-y-auto">
          <div className="flex items-center justify-between px-4 pb-2.5 pt-3.5" style={{ borderBottom: `1px solid ${SF.line}` }} aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={SF.ink} strokeWidth="1.8" strokeLinecap="round"><line x1="4" y1="7" x2="20" y2="7" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="17" x2="20" y2="17" /></svg>
            <span className="text-sm tracking-[.04em]" style={{ color: '#4A4438' }}>सादा | SAADAA</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={SF.ink} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8h12l-1 12H7z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>
          </div>
          <div className="py-2 text-center text-xs">Trusted by 8 Lakh+ Verified Customers</div>
          {!rows.length && <p className="px-6 py-16 text-center text-xs" style={{ color: SF.mute }}>{empty}</p>}
          {rows.map((row, ri) => (
            <div key={row.name} className="pt-1.5">
              <div className="flex items-baseline justify-between gap-2 px-3.5 pb-2.5 pt-1.5">
                <span className="min-w-0 truncate text-sm">{row.name}</span>
                <span className="flex-none text-xs underline underline-offset-[3px]">View All</span>
              </div>
              <div className="grid grid-cols-2 gap-x-px">
                {row.cards.map(c => <StoreCard key={c.id} c={c} after={after} eager={ri === 0} />)}
              </div>
              {ri === 0 && (
                <div className="font-display px-2.5 py-3 text-center text-xs font-semibold tracking-[.14em]" style={{ background: SF.cream }}>
                  7 - DAY <span style={{ color: SF.red }}>MONEY BACK GUARANTEE</span>
                </div>
              )}
            </div>
          ))}
          <div className="h-20" />
        </div>
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-[4px] whitespace-nowrap rounded-full p-[4px] text-[9px] font-semibold tracking-[.04em]"
          style={{ background: '#fff', boxShadow: '0 6px 18px rgba(0,0,0,.2)' }} aria-hidden="true">
          <span className="rounded-full px-[8px] py-[8px]" style={{ background: SF.sand }}>SIZE ⌄</span>
          {(['women', 'men'] as Gender[]).map(g => (
            <span key={g} className="rounded-full px-[8px] py-[8px]" style={g === gender ? { background: SF.ink, color: '#fff' } : { color: SF.mute }}>{GENDER_LABEL[g].toUpperCase()}</span>
          ))}
          <span className="rounded-full px-2.5 py-[8px]" style={{ background: SF.ink, color: '#fff' }}>FILTER</span>
        </div>
      </div>
    </div>
  )
}

function Segmented<T extends string>({ label, items, value, onChange, size = 'md' }: {
  label: string; items: { id: T; label: string }[]; value: T; onChange: (v: T) => void; size?: 'md' | 'sm'
}) {
  return (
    <div role="tablist" aria-label={label} className="flex min-w-0 max-w-full flex-none gap-1 overflow-x-auto rounded-xl p-1" style={{ background: 'var(--bg-muted)' }}>
      {items.map(t => {
        const on = t.id === value
        return (
          <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.id)}
            className={cn('min-h-11 flex-none rounded-[9px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
              size === 'sm' ? 'px-3 text-[13px]' : 'px-4 text-sm')}
            style={on ? { background: 'var(--text-primary)', color: 'var(--bg-white)' } : { color: 'var(--text-secondary)' }}>
            {t.label}
          </button>
        )
      })}
    </div>
  )
}

// ── What moves ────────────────────────────────────────────────────────────────────────────────

const TILE = 104
const GAP = 12
const LINK_H = 72
const slotX = (i: number) => i * (TILE + GAP) + TILE / 2

function Tile({ c, rank, moved }: { c: Card; rank: number; moved: boolean }) {
  return (
    <figure className="m-0 flex-none" style={{ width: TILE }}>
      <div className="relative overflow-hidden rounded-lg" style={{ aspectRatio: '3 / 4', background: 'var(--bg-muted)', boxShadow: moved ? '0 0 0 2px var(--brand-primary)' : undefined }}>
        {c.img && <img src={c.img} alt="" loading="lazy" className="block h-full w-full object-cover" />}
        <span className="absolute left-1.5 top-1.5 rounded-full px-1.5 py-px text-[10px] font-semibold" style={{ background: 'rgba(255,255,255,.92)', color: '#1A1712' }}>{rank}</span>
      </div>
      <figcaption className="mt-1 truncate text-[11px] font-medium" title={c.colour}>{c.colour}</figcaption>
    </figure>
  )
}

/** One style: the colours live now (top row) and after tonight (bottom row), old slot → new slot. */
function StyleMoves({ ch }: { ch: StyleChange }) {
  const n = Math.max(ch.before.length, ch.after.length)
  const width = n * TILE + (n - 1) * GAP
  const movedFrom = new Set(ch.links.filter(l => l.from !== l.to).map(l => l.from))
  const movedTo = new Set(ch.links.filter(l => l.from !== l.to).map(l => l.to))
  // Faint straight lines first, so the moved curves draw over them.
  const links = [...ch.links].sort((a, b) => Number(a.from !== a.to) - Number(b.from !== b.to))
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-2xl border p-4" style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
      <header className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="font-display m-0 min-w-0 text-base font-semibold tracking-[-.01em]">{ch.name}</h3>
        <span className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>{ch.summary}</span>
      </header>
      {/* One scroll box for both rows, so the connectors stay aligned on narrow screens. */}
      <div className="overflow-x-auto pb-1">
        <div className="relative mx-auto" style={{ width }}>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[.1em]" style={{ color: 'var(--text-tertiary)' }}>Live now</p>
          <div className="flex" style={{ gap: GAP }}>
            {ch.before.map((c, i) => <Tile key={c.id} c={c} rank={i + 1} moved={movedFrom.has(i)} />)}
          </div>
          <div className="relative" style={{ height: LINK_H }}>
            <svg width={width} height={LINK_H} className="absolute inset-0 overflow-visible" fill="none" aria-hidden="true">
              {links.map(l => {
                const x1 = slotX(l.from), x2 = slotX(l.to)
                if (l.from === l.to) return <line key={`${l.from}-${l.to}`} x1={x1} y1={4} x2={x2} y2={LINK_H - 4} style={{ stroke: 'var(--border-mid)' }} strokeWidth="1.5" />
                const up = l.to < l.from
                return (
                  <path key={`${l.from}-${l.to}`} className="sp-link" pathLength={1}
                    d={`M${x1} 4 C${x1} ${LINK_H / 2}, ${x2} ${LINK_H / 2}, ${x2} ${LINK_H - 4}`}
                    style={{ stroke: up ? 'var(--brand-hover)' : 'var(--accent-amber)' }} strokeWidth="2.5" strokeLinecap="round" />
                )
              })}
            </svg>
            {ch.links.filter(l => l.from !== l.to).map(l => {
              const up = l.to < l.from
              return (
                <span key={`p${l.from}`} className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={{ left: (slotX(l.from) + slotX(l.to)) / 2, top: LINK_H / 2, ...(up ? { background: 'var(--success-bg)', color: 'var(--success-text)' } : { background: 'var(--warning-bg)', color: 'var(--warning-text)' }) }}>
                  {up ? `↑${l.from - l.to}` : `↓${l.to - l.from}`}
                </span>
              )
            })}
          </div>
          <div className="flex" style={{ gap: GAP }}>
            {ch.after.map((c, i) => <Tile key={c.id} c={c} rank={i + 1} moved={movedTo.has(i)} />)}
          </div>
          <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[.1em]" style={{ color: 'var(--text-link)' }}>After tonight</p>
        </div>
      </div>
    </section>
  )
}

// ── Why + style order ────────────────────────────────────────────────────────────────────────

function Why({ d, g, gender }: { d: PageDiff; g: GenderDiff | undefined; gender: Gender }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-2xl border p-5" style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
      <span className="text-[11px] font-semibold uppercase tracking-[.12em]" style={{ color: 'var(--text-tertiary)' }}>{d.page.title} · {GENDER_LABEL[gender]}</span>
      <span className="font-display text-[22px] font-semibold leading-tight tracking-[-.02em]">{g?.headline ?? 'Nothing moves tonight'}</span>
      {g?.subline && <span className="text-sm leading-normal" style={{ color: 'var(--text-secondary)' }}>{g.subline}</span>}
      {d.error && (
        <p className="mt-1 flex items-start gap-1.5 rounded-lg px-3 py-2 text-xs" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" /> This page will not be published tonight: {d.error}
        </p>
      )}
    </div>
  )
}

function Disclosure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group" open>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 text-[13px] font-semibold [&::-webkit-details-marker]:hidden" style={{ color: 'var(--text-link)' }}>
        {label} <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      {children}
    </details>
  )
}

function StyleOrder({ cats }: { cats: CategoryMove[] }) {
  if (!cats.length) return null
  const live = cats.filter(c => c.after !== null)
  const moved = cats.filter(c => c.before !== c.after)
  const full = (
    <ol className="m-0 mt-1 flex list-none flex-col gap-1.5 p-0 text-[13px]">
      {live.map(c => (
        <li key={c.name} className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-6 w-6 flex-none items-center justify-center rounded-md text-xs font-semibold" style={{ background: 'var(--bg-white)' }}>{c.after}</span>
          <span className="min-w-0 truncate">{c.name}</span>
        </li>
      ))}
    </ol>
  )
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-2xl px-5 py-3" style={{ background: 'var(--bg-page-alt)', border: '1px solid var(--border-soft)' }}>
      {!moved.length ? (
        <>
          <span className="pt-2 text-[13px] font-semibold">All {live.length} styles keep their place</span>
          <Disclosure label="Style order">{full}</Disclosure>
        </>
      ) : (
        <>
          <span className="pt-2 text-[13px] font-semibold">Style order tonight</span>
          <ul className="m-0 mt-1 flex list-none flex-col gap-1.5 p-0 text-[13px]">
            {moved.map(c => {
              const up = c.before === null || (c.after !== null && c.after < c.before)
              return (
                <li key={c.name} className="flex min-w-0 items-center gap-2.5">
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <span className="flex-none font-semibold" style={{ color: up ? 'var(--success-text)' : 'var(--warning-text)' }}>
                    {c.before === null ? `new at No. ${c.after}` : c.after === null ? 'leaves the page'
                      : `${up ? '↑' : '↓'} No. ${c.before} → No. ${c.after}`}
                  </span>
                </li>
              )
            })}
          </ul>
          {live.length > moved.length && <Disclosure label={`All ${live.length} styles`}>{full}</Disclosure>}
        </>
      )}
    </div>
  )
}

// ── Body ─────────────────────────────────────────────────────────────────────────────────────

const STAMP = 'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold'

function Body({ d, gender }: { d: PageDiff; gender: Gender }) {
  const g = d.genders.find(x => x.gender === gender)
  const quiet = !!d.beforeCount && !g?.moves.length && !g?.reordered
  const [view, setView] = useState<'before' | 'after'>('after')
  const empty = `No ${GENDER_LABEL[gender]} products on this page.`

  if (quiet) {
    return (
      <div className="mx-auto grid max-w-[1000px] items-start gap-6 @min-[900px]:grid-cols-[minmax(0,1fr)_auto]">
        <div className="flex min-w-0 flex-col gap-4">
          <Why d={d} g={g} gender={gender} />
          <StyleOrder cats={g?.categories ?? []} />
        </div>
        <div className="flex min-w-0 flex-col items-center gap-3">
          <span className={STAMP} style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--success-mid)' }} aria-hidden="true" /> No change tonight
          </span>
          <Phone rows={g?.before ?? []} gender={gender} after={false} empty={empty} />
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-[1000px] flex-col gap-4">
      {g?.changes.map(ch => <StyleMoves key={ch.name} ch={ch} />)}
      <Why d={d} g={g} gender={gender} />
      <StyleOrder cats={g?.categories ?? []} />
      <details className="group rounded-2xl border px-5" style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }} open={!g?.changes.length}>
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          See it on the page <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="flex flex-col items-center gap-4 pb-6 pt-1">
          <Segmented label="Which version" size="sm" value={view} onChange={setView}
            items={[{ id: 'before', label: 'Live now' }, { id: 'after', label: 'After tonight' }]} />
          {view === 'before'
            ? <Phone rows={g?.before ?? []} gender={gender} after={false} empty={d.beforeCount ? empty : 'This page has no snapshot yet — tonight’s sync creates it.'} />
            : <Phone rows={g?.after ?? []} gender={gender} after empty={empty} />}
        </div>
      </details>
    </div>
  )
}

export function SyncPreview({ open, onClose, diffs, error, initialPage, onSync }: {
  open: boolean
  onClose: () => void
  /** null while tonight's rebuild is still running. */
  diffs: PageDiff[] | null
  error: string
  /** Source handle of the page to open on. */
  initialPage: string | null
  onSync: () => void
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const [gender, setGender] = useState<Gender>('women')
  const source = picked ?? initialPage ?? diffs?.[0]?.page.source ?? null
  const d = diffs?.find(x => x.page.source === source) ?? diffs?.[0]

  const close = () => { setPicked(null); onClose() }

  return (
    <Dialog.Root open={open} onOpenChange={o => { if (!o) close() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] animate-fade-in" style={{ background: 'rgba(23, 20, 16, 0.48)' }} />
        {/* inset 16px on every side = max-height calc(100dvh - 32px); header and footer stay, the body scrolls */}
        <Dialog.Content
          className="@container fixed inset-2 z-[60] mx-auto flex max-w-[1180px] flex-col overflow-hidden rounded-3xl border animate-fade-in focus:outline-none sm:inset-4"
          style={{ background: 'var(--bg-page-alt)', borderColor: 'var(--border-primary)', boxShadow: 'var(--shadow-xl)' }}>
          <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3.5 sm:px-6" style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
            <div className="flex min-w-0 flex-1 basis-[240px] flex-col gap-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-[.14em]" style={{ color: 'var(--text-link)' }}>Preview · nothing is written</span>
              <Dialog.Title className="font-display m-0 text-lg font-semibold tracking-[-.02em] sm:text-xl">What changes at tonight’s 2:00 AM sync</Dialog.Title>
              <Dialog.Description className="sr-only">Which colours change places on each page tonight, and the page after the sync.</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label="Close preview"
                className="order-2 inline-flex h-11 w-11 flex-none items-center justify-center rounded-xl border transition-colors hover:border-[var(--border-mid)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] @min-[1000px]:order-3"
                style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)', color: 'var(--text-primary)' }}>
                <X className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            </Dialog.Close>
            {d && (
              <div className="order-3 flex min-w-0 basis-full gap-2 overflow-x-auto @min-[1000px]:order-2 @min-[1000px]:basis-auto">
                {diffs && diffs.length > 1 && (
                  <Segmented label="Page" value={source ?? ''} onChange={setPicked}
                    items={diffs.map(x => ({ id: x.page.source, label: shortTitle(x.page.title) }))} />
                )}
                <Segmented label="Gender" value={gender} onChange={setGender}
                  items={(['women', 'men'] as Gender[]).map(x => ({ id: x, label: GENDER_LABEL[x] }))} />
              </div>
            )}
          </header>

          <div className="@container min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            {!diffs && !error && (
              <div className="py-24 text-center"><Spinner /><p className="mt-3 text-sm" style={{ color: 'var(--text-tertiary)' }}>Rebuilding every page from the live catalogue…</p></div>
            )}
            {error && !diffs && <p className="rounded-lg px-4 py-3 text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>{error}</p>}
            {diffs && !d && <p className="py-24 text-center text-sm" style={{ color: 'var(--text-tertiary)' }}>No sub-pages to preview.</p>}
            {/* key = page + gender: the view resets and the one-time draw-in replays on a new view */}
            {d && <Body key={`${d.page.source}-${gender}`} d={d} gender={gender} />}
          </div>

          <footer className="flex justify-end gap-2.5 border-t px-4 py-3 sm:px-6" style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
            <button type="button" onClick={close}
              className="min-h-11 flex-1 rounded-xl border px-5 text-sm font-semibold transition-colors hover:border-[var(--border-mid)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:flex-none"
              style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)', color: 'var(--text-primary)' }}>Close</button>
            <button type="button" onClick={onSync}
              className="min-h-11 flex-1 rounded-xl px-5 text-sm font-semibold transition-colors hover:bg-[var(--brand-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:flex-none"
              style={{ background: 'var(--brand-primary)', color: 'var(--primary-foreground)' }}>Sync now</button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
