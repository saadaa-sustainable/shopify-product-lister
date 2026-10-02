'use client'

import { useEffect, useState } from 'react'
import { ArrowDownWideNarrow, EyeOff, Eye, ExternalLink, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import type { HiddenEntry, KeepEntry, RankList, RankItem } from '@/lib/nav-rank'

const CONFIRM = 'This will write to Shopify — confirm?'
const STORE = 'https://saadaa.in'

async function post<T>(body: object): Promise<T> {
  const res = await fetch('/api/shopify/home-nav', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const json = await res.json()
  if (!res.ok) throw new Error(json.error || 'Request failed')
  return json as T
}

/** Inline two-step write: the first click asks, the second writes. */
export function ConfirmWrite({ label, busy, onConfirm, variant = 'primary', disabled }: {
  label: React.ReactNode; busy: boolean; onConfirm: () => void; variant?: 'primary' | 'ghost' | 'secondary'; disabled?: boolean
}) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return <Button size="sm" variant={variant} className="text-xs" disabled={busy || disabled} onClick={() => setAsking(true)}>{label}</Button>
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--warning-text)' }}>
      <b>{CONFIRM}</b>
      <Button size="sm" variant="ghost" className="text-xs" disabled={busy} onClick={() => setAsking(false)}>Cancel</Button>
      <Button size="sm" className="text-xs" loading={busy} disabled={busy} onClick={() => { onConfirm(); setAsking(false) }}>Confirm</Button>
    </span>
  )
}

const n = (v: number | null) => (v === null ? '–' : Math.round(v).toLocaleString('en-IN'))

function status(i: RankItem): { text: string; tone: 'error' | 'success' | 'warning' | 'muted' } | null {
  if (i.willHide) return { text: `Will hide — all ${i.products ?? 0} products at 0 stock`, tone: 'error' }
  if (i.willUnhide) return { text: `Will unhide — stock back (${n(i.stock)} units)`, tone: 'success' }
  if (i.kept && i.stock === 0) return { text: 'Kept visible (never auto-hide)', tone: 'warning' }
  if (i.disabled) return { text: 'hidden', tone: 'muted' }
  if (i.fixed) return { text: 'keeps its slot', tone: 'muted' }
  return null
}

const TONE = {
  error: { background: 'var(--error-bg)', color: 'var(--error-text)' },
  success: { background: 'var(--success-bg)', color: 'var(--success-text)' },
  warning: { background: 'var(--warning-bg)', color: 'var(--warning-text)' },
  muted: { background: 'var(--bg-muted)', color: 'var(--text-mid)' },
}

function ListReport({ list }: { list: RankList }) {
  return (
    <section className="overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border-primary)' }}>
      <header className="flex items-center justify-between px-3 py-2 text-xs font-bold" style={{ background: 'var(--bg-page-alt)' }}>
        <span>{list.label}</span>
        <span style={{ color: list.moved ? 'var(--warning-text)' : 'var(--text-mid)' }}>{list.moved ? 'changes' : 'already in order'}</span>
      </header>
      <ul className="divide-y text-xs" style={{ borderColor: 'var(--border-soft)' }}>
        {list.items.map((i, k) => {
          const st = status(i)
          return (
            <li key={i.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5" style={{ opacity: i.disabled && !i.willHide ? 0.55 : 1 }}>
              <span className="w-14 flex-shrink-0 font-mono" style={{ color: i.was === k + 1 ? 'var(--text-tertiary)' : 'var(--text-link)', fontVariantNumeric: 'tabular-nums' }}>
                {i.was === k + 1 ? `#${k + 1}` : `${i.was} → ${k + 1}`}
              </span>
              <span className="min-w-0 flex-1 truncate" style={{ textDecoration: i.willHide ? 'line-through' : undefined }}>{i.title}</span>
              {i.badgeChange === 'add' && <span className="rounded px-1.5 py-0.5 text-[10px] font-bold" style={{ background: '#ffee03', color: '#1c1c1c' }}>→ Best Seller</span>}
              {i.badgeChange === 'remove' && <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={TONE.muted}>Best Seller removed</span>}
              {!i.badgeChange && i.badge && <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase" style={TONE.muted}>{i.badge}</span>}
              {st && <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" style={TONE[st.tone]}>{st.text}</span>}
              {!i.fixed && (
                <span className="flex-shrink-0 font-mono text-[11px]" style={{ color: 'var(--text-mid)', fontVariantNumeric: 'tabular-nums' }}>
                  sold30 {n(i.sold30)} · stock {n(i.stock)}
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

interface Applied { rows: unknown; history?: unknown; rankHidden?: HiddenEntry[]; rankKeep?: KeepEntry[]; note?: string; warning?: string }

/** "Sort by best sellers + stock": preview every sub-list, then one confirmed write. */
export function NavRankDialog({ open, onClose, blocked, onApplied }: {
  open: boolean
  onClose: () => void
  /** Staged edits exist — applying would write under them. */
  blocked: boolean
  onApplied: (json: Applied) => void
}) {
  const toast = useToast()
  const [lists, setLists] = useState<RankList[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    if (!open) return
    setLists(null); setError(''); setLoading(true)
    post<{ lists: RankList[] }>({ action: 'rank-preview' })
      .then(d => setLists(d.lists))
      .catch(e => setError(e instanceof Error ? e.message : 'Preview failed'))
      .finally(() => setLoading(false))
  }, [open])

  const apply = async () => {
    setBusy(true)
    try {
      const json = await post<Applied>({ action: 'rank-apply' })
      onApplied(json)
      if (json.warning) toast.show(json.warning, { tone: 'error' })
      else toast.show(json.note ?? 'Drawer sorted', { tone: 'success' })
      onClose()
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Apply failed', { tone: 'error' })
    } finally { setBusy(false) }
  }

  const moved = lists?.filter(l => l.moved) ?? []
  const shown = showAll ? lists ?? [] : moved

  return (
    <Modal open={open} onClose={onClose} title="Sort by best sellers + stock" width={760}>
      <p className="mb-3 text-xs" style={{ color: 'var(--text-mid)' }}>
        Every dropdown is ranked by 0.7 × 30-day units sold + 0.3 × units in stock. The top 2 get the
        Best Seller badge (lists of 3+ visible links, with sales), NEW links follow, collections with every
        product at 0 stock are hidden. Shop All and non-collection links keep their slot. Nothing is written until you apply.
      </p>
      {loading && <div className="py-10 text-center"><Spinner /><p className="mt-2 text-xs" style={{ color: 'var(--text-mid)' }}>Reading sales and stock…</p></div>}
      {error && <p className="rounded-lg px-3 py-2 text-xs" style={TONE.error}>{error}</p>}
      {lists && (
        <>
          <div className="mb-2 flex items-center justify-between text-xs" style={{ color: 'var(--text-mid)' }}>
            <span>{moved.length} of {lists.length} dropdowns change.</span>
            {lists.length > moved.length && (
              <button type="button" className="font-semibold" style={{ color: 'var(--text-link)' }} onClick={() => setShowAll(v => !v)}>
                {showAll ? 'Only changes' : `Show all ${lists.length}`}
              </button>
            )}
          </div>
          <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
            {shown.map(l => <ListReport key={l.id} list={l} />)}
            {!shown.length && <p className="py-6 text-center text-sm" style={{ color: 'var(--text-mid)' }}>The drawer is already in order.</p>}
          </div>
          {blocked && (
            <p className="mt-3 flex items-start gap-1.5 rounded-lg px-3 py-2 text-xs" style={TONE.warning}>
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
              You have staged changes. Push or discard them first, so the sort does not write over them.
            </p>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="secondary" size="sm" className="text-xs" onClick={onClose} disabled={busy}>Close</Button>
            <ConfirmWrite label="Apply to live menu" busy={busy} disabled={blocked || !moved.length} onConfirm={() => void apply()} />
          </div>
        </>
      )}
    </Modal>
  )
}

export function SortButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button variant="secondary" size="sm" className="text-xs" onClick={onClick} disabled={disabled}>
      <ArrowDownWideNarrow className="h-3.5 w-3.5" aria-hidden="true" /> Sort by best sellers + stock
    </Button>
  )
}

const stamp = (iso: string) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }) : '')

/** Every link the stock ranking hid, with why — and a confirmed way back. */
export function HiddenByStock({ entries, blocked, onChanged }: {
  entries: HiddenEntry[]
  blocked: boolean
  onChanged: (json: Applied) => void
}) {
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [keep, setKeep] = useState<Record<string, boolean>>({})
  if (!entries.length) return null

  const groups = new Map<string, HiddenEntry[]>()
  for (const e of entries) groups.set(e.sub || 'Other', [...(groups.get(e.sub || 'Other') ?? []), e])

  const showAgain = async (e: HiddenEntry) => {
    setBusy(e.blockId)
    try {
      const json = await post<Applied>({ action: 'rank-unhide', blockId: e.blockId, keep: !!keep[e.blockId] })
      onChanged(json)
      toast.show(json.note ?? 'Shown again', { tone: 'success' })
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not show it again', { tone: 'error' })
    } finally { setBusy(null) }
  }

  return (
    <section className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }}>
      <header className="border-b px-4 py-3 sm:px-5" style={{ borderColor: 'var(--border-soft)' }}>
        <h2 className="flex items-center gap-2 text-sm font-bold"><EyeOff className="h-4 w-4" aria-hidden="true" /> Hidden by stock</h2>
        <p className="text-xs" style={{ color: 'var(--text-mid)' }}>
          {entries.length} link{entries.length === 1 ? '' : 's'} hidden because every product is at 0 stock. The next sort shows them again once stock is back.
        </p>
      </header>
      {[...groups].map(([sub, list]) => (
        <div key={sub}>
          <p className="px-4 pt-2.5 text-[11px] font-bold uppercase tracking-wide sm:px-5" style={{ color: 'var(--text-tertiary)' }}>{sub}</p>
          <ul className="divide-y" style={{ borderColor: 'var(--border-soft)' }}>
            {list.map(e => (
              <li key={e.blockId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{e.title}</p>
                  <p className="text-[11px]" style={{ color: 'var(--text-mid)' }}>
                    {e.reason}{e.hiddenAt ? ` · hidden ${stamp(e.hiddenAt)}` : ''}
                    {e.handle && (
                      <> · <a href={`${STORE}/collections/${e.handle}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5" style={{ color: 'var(--text-link)' }}>
                        {e.handle} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a></>
                    )}
                  </p>
                </div>
                <Checkbox label="Never auto-hide this link" checked={!!keep[e.blockId]}
                  onChange={ev => setKeep(k => ({ ...k, [e.blockId]: ev.target.checked }))} className="text-xs" />
                <ConfirmWrite variant="secondary" busy={busy === e.blockId} disabled={blocked || (busy !== null && busy !== e.blockId)}
                  label={<><Eye className="h-3.5 w-3.5" aria-hidden="true" /> Show again</>} onConfirm={() => void showAgain(e)} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {blocked && <p className="px-4 py-2 text-[11px] sm:px-5" style={{ color: 'var(--warning-text)' }}>Push or discard your staged changes before showing a link again.</p>}
    </section>
  )
}

/** The small marker on a kept row in the item list, with a confirmed Remove. */
export function KeepMarker({ entry, onRemoved }: { entry: KeepEntry; onRemoved: (keep: KeepEntry[]) => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const remove = async () => {
    setBusy(true)
    try {
      const json = await post<{ rankKeep: KeepEntry[]; note?: string }>({ action: 'rank-keep-remove', blockId: entry.blockId })
      onRemoved(json.rankKeep)
      toast.show(json.note ?? 'Removed', { tone: 'success' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not remove', { tone: 'error' })
    } finally { setBusy(false); setAsking(false) }
  }
  return (
    <span className="inline-flex flex-shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
      style={TONE.warning} title={`Never auto-hidden by the stock sort${entry.by ? ` — set by ${entry.by}` : ''}`}>
      Never auto-hide
      {asking ? (
        <>
          <b className="ml-1">{CONFIRM}</b>
          <button type="button" className="ml-1 underline" disabled={busy} onClick={() => setAsking(false)}>Cancel</button>
          <button type="button" className="ml-1 underline" disabled={busy} onClick={() => void remove()}>{busy ? '…' : 'Confirm'}</button>
        </>
      ) : (
        <button type="button" className="ml-1 underline" aria-label={`Remove never auto-hide from ${entry.title}`} onClick={() => setAsking(true)}>Remove</button>
      )}
    </span>
  )
}
