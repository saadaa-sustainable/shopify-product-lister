'use client'

import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X, AlertTriangle } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { cn } from '@/lib/utils'
import type { Card, Gender, PageDiff, RowView } from '@/lib/subpage-snapshots'

/** "Preview tonight's sync": the page as shoppers see it now beside the page after tonight's
 *  rebuild, on two storefront phones, with what moves and why in between. Nothing is written. */

const GENDER_LABEL: Record<Gender, string> = { women: 'Women', men: 'Men' }
export const shortTitle = (title: string) => title.replace(/^shop all\s+/i, '')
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
          <span className="absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ background: SF.off, color: SF.ink }}>
            {c.move! > 0 ? `↑ ${c.move}` : `↓ ${-c.move!}`}
          </span>
        )}
        {after && c.fresh && (
          <span className="absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ background: SF.off, color: SF.ink }}>New</span>
        )}
        <div className="absolute inset-x-0 bottom-0 flex min-w-0 justify-between gap-1 px-[7px] pb-1.5 pt-[18px] text-[9px] uppercase tracking-[.04em] text-white"
          style={{ background: 'linear-gradient(transparent, rgba(0,0,0,.45))' }}>
          <span className="min-w-0 truncate">{c.colour}</span><span className="flex-none">{c.sizes}</span>
        </div>
      </div>
      <div className="flex items-center gap-1 whitespace-nowrap px-[7px] pb-0.5 pt-[7px] text-[11px]" style={{ color: SF.ink }}>
        <b>₹ {rupees(c.price)}</b>
        {c.mrp > c.price && <s className="text-[9px]" style={{ color: '#8A8273' }}>₹{rupees(c.mrp)}</s>}
        {c.off > 0 && <span className="px-1 py-px text-[8px] font-bold" style={{ background: SF.off }}>{c.off}% OFF</span>}
      </div>
      <div className="px-[7px] text-[10px]" style={{ color: SF.mute }}>
        {c.rating > 0
          ? <><span style={{ color: SF.star }} aria-hidden="true">★★★★★</span> {c.rating.toFixed(1)}{c.count > 0 && ` (${c.count})`}</>
          : 'New'}
      </div>
    </div>
  )
}

function Phone({ label, rows, gender, after, empty }: { label: string; rows: RowView[]; gender: Gender; after: boolean; empty: string }) {
  return (
    <figure className="flex min-w-0 flex-col items-center gap-3">
      <figcaption className="text-[13px] font-semibold uppercase tracking-[.1em]" style={{ color: after ? 'var(--text-link)' : 'var(--text-tertiary)' }}>{label}</figcaption>
      <div className="box-border h-[760px] w-full max-w-[344px] rounded-[44px] p-3" style={{ background: '#1A1712', boxShadow: 'var(--shadow-lg)' }}>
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
          <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-[3px] whitespace-nowrap rounded-full p-[3px] text-[9px] font-bold tracking-[.04em]"
            style={{ background: '#fff', boxShadow: '0 6px 18px rgba(0,0,0,.2)' }} aria-hidden="true">
            <span className="rounded-full px-[9px] py-[7px]" style={{ background: SF.sand }}>SIZE ⌄</span>
            {(['women', 'men'] as Gender[]).map(g => (
              <span key={g} className="rounded-full px-[9px] py-[7px]" style={g === gender ? { background: SF.ink, color: '#fff' } : { color: SF.mute }}>{GENDER_LABEL[g].toUpperCase()}</span>
            ))}
            <span className="rounded-full px-2.5 py-[7px]" style={{ background: SF.ink, color: '#fff' }}>FILTER</span>
          </div>
        </div>
      </div>
    </figure>
  )
}

function Tabs<T extends string | number>({ label, items, value, onChange }: {
  label: string; items: { id: T; label: string }[]; value: T; onChange: (v: T) => void
}) {
  return (
    <div role="tablist" aria-label={label} className="flex min-w-0 gap-1 overflow-x-auto rounded-xl p-1" style={{ background: 'var(--bg-muted)' }}>
      {items.map(t => {
        const on = t.id === value
        return (
          <button key={String(t.id)} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.id)}
            className="min-h-11 flex-none rounded-[9px] px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            style={on ? { background: 'var(--text-primary)', color: 'var(--bg-white)' } : { color: 'var(--text-secondary)' }}>
            {t.label}
          </button>
        )
      })}
    </div>
  )
}

const PILL = 'flex-none rounded-full px-2.5 py-1 text-xs font-bold'

function Changes({ d, gender, onClose, onSync }: { d: PageDiff; gender: Gender; onClose: () => void; onSync: () => void }) {
  const g = d.genders.find(x => x.gender === gender)
  const order = g?.categories ?? []
  return (
    <div className="flex min-w-0 flex-col gap-4 lg:pt-[34px]">
      <div className="flex flex-col gap-3 rounded-[20px] border p-[22px]" style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
        <span className="text-xs font-semibold uppercase tracking-[.12em]" style={{ color: 'var(--text-tertiary)' }}>{d.page.title} · {GENDER_LABEL[gender]}</span>
        <span className="font-display text-[26px] font-bold leading-[1.15] tracking-[-.02em]">{g?.headline ?? 'Nothing moves tonight'}</span>
        <span className="text-sm leading-normal" style={{ color: 'var(--text-secondary)' }}>{g?.subline}</span>
        {d.error && (
          <p className="flex items-start gap-1.5 rounded-lg px-3 py-2 text-xs" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" /> This page will not be published tonight: {d.error}
          </p>
        )}
      </div>

      {!!g?.moves.length && (
        <ul className="flex flex-col gap-3 rounded-[20px] border px-5 py-[18px]" style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
          {g.moves.map(m => {
            const up = m.to < m.from
            return (
              <li key={m.id} className="flex min-w-0 items-center gap-3">
                {m.img
                  ? <img src={m.img} alt="" loading="lazy" className="h-[52px] w-10 flex-none rounded-lg object-cover" />
                  : <span className="h-[52px] w-10 flex-none rounded-lg" style={{ background: 'var(--bg-muted)' }} />}
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-semibold">{m.colour}</span>
                  <span className="truncate text-xs" style={{ color: 'var(--text-tertiary)' }}>{m.style} · No. {m.from} → No. {m.to}</span>
                </div>
                <span className={PILL} style={up ? { background: 'var(--success-bg)', color: 'var(--success-text)' } : { background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
                  {up ? `↑ ${m.from - m.to}` : `↓ ${m.to - m.from}`}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {order.length > 0 && (
        <div className="flex flex-col gap-2.5 rounded-[20px] px-5 py-[18px]" style={{ background: 'var(--bg-page-alt)', border: '1px solid var(--border-soft)' }}>
          <span className="text-[13px] font-semibold">Style order tonight</span>
          <ol className="flex flex-col gap-2.5">
            {order.map(c => (
              <li key={c.name} className="flex min-w-0 items-center gap-2.5 text-[13px]" style={{ opacity: c.after === null ? 0.55 : 1 }}>
                <span className="inline-flex h-6 w-6 flex-none items-center justify-center rounded-[7px] text-xs font-bold" style={{ background: 'var(--bg-white)' }}>{c.after ?? '–'}</span>
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="flex-none" style={{ color: c.before === c.after ? 'var(--text-tertiary)' : c.after !== null && c.before !== null && c.after < c.before ? 'var(--success-text)' : 'var(--warning-text)' }}>
                  {c.before === null ? 'new' : c.after === null ? 'leaves' : c.before === c.after ? 'holds' : `from No. ${c.before}`}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="mt-1 flex gap-2.5">
        <button type="button" onClick={onClose}
          className="min-h-12 flex-1 rounded-xl border text-sm font-semibold transition-colors hover:border-[var(--border-mid)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)', color: 'var(--text-primary)' }}>Close</button>
        <button type="button" onClick={onSync}
          className="min-h-12 flex-1 rounded-xl text-sm font-semibold transition-colors hover:bg-[var(--brand-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          style={{ background: 'var(--brand-primary)', color: 'var(--primary-foreground)' }}>Sync now</button>
      </div>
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
  const g = d?.genders.find(x => x.gender === gender)

  const close = () => { setPicked(null); onClose() }

  return (
    <Dialog.Root open={open} onOpenChange={o => { if (!o) close() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] animate-fade-in" style={{ background: 'rgba(23, 20, 16, 0.48)' }} />
        <Dialog.Content
          className="fixed inset-2 z-[60] mx-auto flex max-w-[1340px] flex-col overflow-hidden rounded-3xl border animate-fade-in focus:outline-none sm:inset-6"
          style={{ background: 'var(--bg-page-alt)', borderColor: 'var(--border-primary)', boxShadow: 'var(--shadow-xl)' }}>
          <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-4 sm:px-7 sm:py-[22px]" style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-[.14em]" style={{ color: 'var(--text-link)' }}>Preview · nothing is written</span>
              <Dialog.Title className="font-display m-0 text-xl font-bold tracking-[-.02em] sm:text-[26px]">What changes at tonight’s 2:00 AM sync</Dialog.Title>
              <Dialog.Description className="sr-only">The page as shoppers see it now beside the page after tonight’s sync.</Dialog.Description>
            </div>
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">
              {diffs && diffs.length > 1 && (
                <Tabs label="Page" value={source ?? ''} onChange={setPicked}
                  items={diffs.map(x => ({ id: x.page.source, label: shortTitle(x.page.title) }))} />
              )}
              {d && (
                <Tabs label="Gender" value={gender} onChange={setGender}
                  items={(['women', 'men'] as Gender[]).map(x => ({ id: x, label: GENDER_LABEL[x] }))} />
              )}
              <Dialog.Close asChild>
                <button type="button" aria-label="Close preview"
                  className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-xl border transition-colors hover:border-[var(--border-mid)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)', color: 'var(--text-primary)' }}>
                  <X className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {!diffs && !error && (
              <div className="py-24 text-center"><Spinner /><p className="mt-3 text-sm" style={{ color: 'var(--text-tertiary)' }}>Rebuilding every page from the live catalogue…</p></div>
            )}
            {error && !diffs && <p className="m-6 rounded-lg px-4 py-3 text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>{error}</p>}
            {diffs && !d && <p className="py-24 text-center text-sm" style={{ color: 'var(--text-tertiary)' }}>No sub-pages to preview.</p>}
            {d && (
              /* key = page + gender, so the one-time move animation replays when the view changes */
              <div key={`${d.page.source}-${gender}`}
                className="grid grid-cols-1 items-start gap-9 px-4 py-6 sm:px-10 lg:grid-cols-[344px_minmax(0,1fr)_344px]">
                <div className="order-2 lg:order-1"><Phone label="Live now" rows={g?.before ?? []} gender={gender} after={false}
                  empty={d.beforeCount ? `No ${GENDER_LABEL[gender]} products on this page.` : 'This page has no snapshot yet — tonight’s sync creates it.'} /></div>
                <div className="order-1 lg:order-2"><Changes d={d} gender={gender} onClose={close} onSync={onSync} /></div>
                <div className="order-3"><Phone label="After tonight’s sync" rows={g?.after ?? []} gender={gender} after empty={`No ${GENDER_LABEL[gender]} products on this page.`} /></div>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
