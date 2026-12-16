'use client'

import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  RotateCcw,
  Trash2,
  Undo2,
  XCircle,
} from 'lucide-react'
import {
  DELTA_PASS,
  FILTER_TABS,
  STATUS_LABEL,
  quickNotesForChannel,
  type ApprovalChannel,
  type SlotDecision,
  type SlotFilter,
  type SlotReview,
} from './status'
import './vault-approvals.css'

// The Content Vault Universal Approval Center, rebuilt for one Lister listing (E-Com or Lifestyle):
//   VaultQueue      = status filter pills + queue rows + batch moderation bar (Vault left column)
//   VaultReviewBox  = sticky review sheet: slot preview strip, fullscreen trigger, review note,
//                     channel-aware quick notes, Approve / Rework / Reject, auto-advance, review history
//   VaultGate       = how the slot decisions turn into the Lister's Final Approval / Final Rework

export interface QueueSlot {
  position: number
  slotCode: string
  src?: string
  version?: number
  deltaE00?: number
}

const pad = (n: number) => String(n).padStart(2, '0')
const fmt = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })

function Thumb({ src, alt, className }: { src?: string; alt: string; className: string }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) return <div className={`${className} flex items-center justify-center bg-[var(--cva-surface-muted)] font-mono text-[10px] text-[var(--cva-label-3)]`}>{alt}</div>
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" className={`${className} object-cover`} onError={() => setBroken(true)} />
}

export function StatusPill({ status, className = '' }: { status: SlotReview['status']; className?: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold cva-pill-${status} ${className}`}>{STATUS_LABEL[status]}</span>
}

/* ───────────────────────────── Queue ───────────────────────────── */

export function VaultQueue({
  slots, reviews, counts, filter, onFilter, selected, onSelect, onOpenFullscreen, checked, onChecked, onBatch, editable, colourName, colourHex, channel = 'ecom', itemId,
}: {
  slots: QueueSlot[]
  reviews: Map<number, SlotReview>
  counts: Record<SlotFilter, number>
  filter: SlotFilter
  onFilter: (f: SlotFilter) => void
  selected: number
  onSelect: (pos: number) => void
  onOpenFullscreen?: (pos: number) => void
  checked: number[]
  onChecked: (next: number[]) => void
  onBatch: (decision: SlotDecision, note: string) => string | null
  editable: boolean
  colourName: string
  colourHex: string
  channel?: ApprovalChannel
  itemId: string
}) {
  const [batchNote, setBatchNote] = useState('')
  const [batchError, setBatchError] = useState('')
  const visible = slots.filter(s => filter === 'all' || reviews.get(s.position)?.status === filter)
  const allChecked = visible.length > 0 && visible.every(s => checked.includes(s.position))

  const runBatch = (d: SlotDecision) => {
    const err = onBatch(d, batchNote)
    if (err) setBatchError(err)
    else {
      setBatchNote('')
      setBatchError('')
    }
  }

  return (
    <section className="cva mt-4 flex flex-col gap-3" aria-label="Slot approval queue" data-testid={`cva-queue-${itemId}`}>
      <div role="tablist" aria-label="Slot approval filter" className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              className="cva-tab"
              onClick={() => { onFilter(tab.id); onChecked([]) }}
              data-testid={`cva-tab-${itemId}-${tab.id}`}
            >
              <span>{tab.label}</span>
              <span className={`font-mono text-[11px] tabular-nums ${filter === tab.id ? 'opacity-85' : 'text-[var(--cva-label-3)]'}`}>{counts[tab.id]}</span>
            </button>
          ))}
        </div>
        {editable && visible.length > 0 && (
          <button
            type="button"
            onClick={() => onChecked(allChecked ? [] : visible.map(s => s.position))}
            className="rounded-full border border-[var(--cva-hairline)] bg-[var(--cva-surface)] px-3 py-1 text-[11.5px] font-semibold text-[var(--cva-label)] transition hover:border-[var(--cva-accent)]"
          >
            {allChecked ? 'Clear Selection' : `Select Visible (${visible.length})`}
          </button>
        )}
      </div>

      <AnimatePresence>
        {editable && checked.length > 0 && (
          <motion.section
            key="batch"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            aria-label="Batch moderation controls"
            className="cva-batch flex flex-wrap items-center gap-2.5 px-4 py-2"
          >
            <span className="rounded-full bg-[var(--cva-primary-ink)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--cva-primary-bg)]">{checked.length}</span>
            <input
              type="text"
              value={batchNote}
              onChange={e => { setBatchNote(e.target.value); setBatchError('') }}
              placeholder="Shared review note for selected slots…"
              aria-label="Batch review note"
              className="h-[32px] min-w-[180px] flex-1 px-3.5 text-[12.5px] focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => runBatch('approved')} className="cva-btn cva-btn-approve h-[30px] px-3 text-[12px]">Approve</button>
              <button type="button" onClick={() => runBatch('rework')} className="cva-btn cva-btn-rework h-[30px] px-3 text-[12px]">Rework</button>
              <button type="button" onClick={() => runBatch('rejected')} className="cva-btn cva-btn-reject h-[30px] px-3 text-[12px]">Reject</button>
              <button type="button" onClick={() => onChecked([])} className="px-2 text-[12px] opacity-75 hover:opacity-100">Done</button>
            </div>
            {batchError && <p role="alert" className="m-0 w-full text-[12px] font-medium">{batchError}</p>}
          </motion.section>
        )}
      </AnimatePresence>

      {visible.length === 0 ? (
        <div className="cva-panel px-6 py-10 text-center">
          <p className="m-0 text-[15px] font-semibold">
            {filter === 'in_review' ? 'Nothing waiting on this listing' : `No ${filter === 'all' ? '' : STATUS_LABEL[filter].toLowerCase() + ' '}slots here`}
          </p>
          <p className="m-0 mt-1.5 text-[13px] text-[var(--cva-label-2)]">
            {counts.all > 0 ? `All ${counts.all} incoming slot(s) on this listing have been reviewed.` : 'No incoming slots on this transfer.'}
          </p>
          {filter !== 'all' && counts.all > 0 && (
            <button type="button" className="cva-chip mt-4 !px-4 !py-1 !text-[12px]" onClick={() => onFilter('all')}>Show all {counts.all} slots</button>
          )}
        </div>
      ) : (
        <div className="cva-panel max-h-[420px] overflow-y-auto">
          {visible.map((s, i) => {
            const r = reviews.get(s.position)!
            const isSel = selected === s.position
            const isChecked = checked.includes(s.position)
            const deltaPass = typeof s.deltaE00 === 'number' && s.deltaE00 <= DELTA_PASS
            return (
              <motion.article
                key={s.position}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.22, delay: Math.min(i, 12) * 0.022 }}
                data-selected={isSel}
                onClick={() => onSelect(s.position)}
                onDoubleClick={() => onOpenFullscreen?.(s.position)}
                className="cva-row group flex cursor-pointer items-center gap-3.5 px-3.5 py-2.5"
                data-testid={`cva-row-${itemId}-${s.position}`}
              >
                <Thumb src={s.src} alt={pad(s.position)} className="h-14 w-11 shrink-0 rounded-[10px] border border-[var(--cva-hairline)]" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className={`m-0 truncate text-[14px] font-semibold ${isSel ? 'text-[var(--cva-accent)]' : ''}`}>
                      <span className="font-mono text-[12px] text-[var(--cva-label-3)]">{pad(s.position)}</span> {s.slotCode}
                    </h4>
                    <span className="flex shrink-0 items-center gap-1">
                      {s.version ? <span className="rounded-full border border-[var(--cva-hairline-strong)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--cva-label-2)]">v{s.version}</span> : null}
                      <StatusPill status={r.status} />
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--cva-label-2)]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full border border-black/20 dark:border-white/25" style={{ backgroundColor: colourHex }} />
                      {colourName}
                    </span>
                    <span className="opacity-35">·</span>
                    <span>{channel === 'lifestyle' ? 'Lifestyle' : 'E-Com'} Image</span>
                    {typeof s.deltaE00 === 'number' && (
                      <>
                        <span className="opacity-35">·</span>
                        <span className={`font-mono text-[11px] font-semibold tabular-nums ${deltaPass ? 'text-[var(--cva-green-ink)]' : 'text-[var(--cva-orange-ink)]'}`}>ΔE₀₀ {s.deltaE00.toFixed(2)}</span>
                      </>
                    )}
                  </div>
                  {r.note && <p className="m-0 mt-1 truncate text-[12px] text-[var(--cva-label-3)]">{r.note}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {onOpenFullscreen && (
                    <button
                      type="button"
                      className="cva-check"
                      title={`Open slot ${pad(s.position)} full screen`}
                      aria-label={`Open slot ${pad(s.position)} in full-screen approval`}
                      onClick={e => { e.stopPropagation(); onOpenFullscreen(s.position) }}
                    >
                      <Maximize2 size={12} strokeWidth={2.2} />
                    </button>
                  )}
                  {editable && (
                    <button
                      type="button"
                      className="cva-check"
                      aria-pressed={isChecked}
                      aria-label={isChecked ? `Deselect slot ${pad(s.position)}` : `Select slot ${pad(s.position)} for batch action`}
                      onClick={e => { e.stopPropagation(); onChecked(isChecked ? checked.filter(p => p !== s.position) : [...checked, s.position]) }}
                    >
                      <Check size={14} strokeWidth={2.4} />
                    </button>
                  )}
                </div>
              </motion.article>
            )
          })}
        </div>
      )}
    </section>
  )
}

/* ─────────────────────────── Review box ─────────────────────────── */

export function VaultReviewBox({
  slot, review, sku, colourName, colourHex, channel = 'ecom', index, total, onPrev, onNext, onOpenFullscreen, onDecide, onReset, autoAdvance, onAutoAdvance, editable, itemId,
}: {
  slot?: QueueSlot
  review?: SlotReview
  sku: string
  colourName: string
  colourHex: string
  channel?: ApprovalChannel
  index: number
  total: number
  onPrev: () => void
  onNext: () => void
  onOpenFullscreen?: () => void
  onDecide: (decision: SlotDecision, note: string) => string | null
  onReset: () => void
  autoAdvance: boolean
  onAutoAdvance: (v: boolean) => void
  editable: boolean
  itemId: string
}) {
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const quickNotes = quickNotesForChannel(channel)

  if (!slot || !review) {
    return (
      <div className="cva cva-panel p-8 text-center">
        <p className="m-0 text-[15px] font-semibold">Select a slot to review</p>
        <p className="m-0 mt-1 text-[13px] text-[var(--cva-label-2)]">Pick any incoming slot to inspect and approve, rework, or reject.</p>
      </div>
    )
  }

  const appendQuick = (text: string) => {
    setError('')
    setNote(prev => {
      const t = prev.trim()
      if (!t) return text
      if (t.includes(text)) return t
      return `${t}\n${text}`
    })
  }
  const decide = (d: SlotDecision) => {
    const err = onDecide(d, note)
    if (err) setError(err)
    else {
      setNote('')
      setError('')
    }
  }
  const deltaPass = typeof slot.deltaE00 === 'number' && slot.deltaE00 <= DELTA_PASS

  return (
    <div className="cva cva-panel" aria-label="Slot review box" data-testid={`cva-review-${itemId}`}>
      <div className="cva-bar flex items-center justify-between gap-2 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[14.5px] font-semibold">{pad(slot.position)} · {slot.slotCode}</span>
          <span className="cva-bar-tag shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold" data-testid={`cva-selected-status-${itemId}`}>{STATUS_LABEL[review.status]}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button type="button" className="cva-nav-pill" onClick={onPrev} disabled={total <= 1} aria-label="Previous slot"><ChevronLeft size={16} /></button>
          <button type="button" className="cva-nav-pill" onClick={onNext} disabled={total <= 1} aria-label="Next slot"><ChevronRight size={16} /></button>
          {onOpenFullscreen && (
            <button
              type="button"
              className="cva-nav-pill cva-btn-primary !border-transparent"
              onClick={onOpenFullscreen}
              title="Open full-screen approval"
              aria-label="Open full-screen approval"
              data-testid={`cva-open-fs-${itemId}`}
            >
              <Maximize2 size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cva-hairline)] px-4 py-2.5 text-[12px] text-[var(--cva-label-2)]">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full border border-black/20 dark:border-white/25" style={{ backgroundColor: colourHex }} />
          <span className="font-semibold text-[var(--cva-label)]">{colourName}</span>
          <span className="opacity-35">·</span>
          <span className="font-mono text-[11px] text-[var(--cva-label-3)]">{sku} · {slot.slotCode}{slot.version ? ` · v${slot.version}` : ''}</span>
        </div>
        {typeof slot.deltaE00 === 'number' && (
          <span className={`font-mono text-[11px] font-semibold tabular-nums ${deltaPass ? 'text-[var(--cva-green-ink)]' : 'text-[var(--cva-orange-ink)]'}`}>ΔE₀₀ {slot.deltaE00.toFixed(2)}</span>
        )}
      </div>

      <div className="p-4">
        {editable ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={`cva-note-${itemId}`} className="text-[12px] font-semibold">Review Note</label>
              <div className="flex flex-wrap items-center gap-1.5">
                {quickNotes.map(q => <button key={q.label} type="button" className="cva-chip" onClick={() => appendQuick(q.text)}>{q.label}</button>)}
              </div>
            </div>
            <textarea
              id={`cva-note-${itemId}`}
              rows={2}
              value={note}
              onChange={e => { setNote(e.target.value); if (error) setError('') }}
              placeholder="Add approval note, rework instructions, or rejection reason…"
              className="cva-input mt-2 px-3.5 py-2.5 text-[13.5px] leading-relaxed"
              data-testid={`cva-note-${itemId}`}
            />
            {error && <p role="alert" className="m-0 mt-2 rounded-[10px] bg-[var(--cva-red-soft)] px-3 py-2 text-[12px] font-medium text-[var(--cva-red-ink)]">{error}</p>}
            <div className="mt-3.5 grid grid-cols-3 gap-2.5">
              <button type="button" className="cva-btn cva-btn-approve h-[42px] text-[13px]" onClick={() => decide('approved')} data-testid={`cva-approve-${itemId}`}>
                <CheckCircle2 size={16} strokeWidth={2.2} />Approve
              </button>
              <button type="button" className="cva-btn cva-btn-rework h-[42px] text-[13px]" onClick={() => decide('rework')} data-testid={`cva-rework-${itemId}`}>
                <RotateCcw size={16} strokeWidth={2.2} />Rework
              </button>
              <button type="button" className="cva-btn cva-btn-reject h-[42px] text-[13px]" onClick={() => decide('rejected')} data-testid={`cva-reject-${itemId}`}>
                <XCircle size={16} strokeWidth={2.2} />Reject
              </button>
            </div>
            <div className="mt-3.5 flex items-center justify-between text-[12px] text-[var(--cva-label-2)]">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <button type="button" role="switch" aria-checked={autoAdvance} aria-label="Auto-advance" className="cva-toggle" onClick={() => onAutoAdvance(!autoAdvance)} />
                <span>Auto-advance</span>
              </label>
              <span className="flex items-center gap-3">
                {review.status !== 'in_review' && (
                  <button type="button" className="inline-flex items-center gap-1 font-semibold hover:text-[var(--cva-label)]" onClick={onReset}><Undo2 size={13} />Undo decision</button>
                )}
                <span className="font-mono text-[11.5px] tabular-nums text-[var(--cva-label-3)]">{index + 1} / {total}</span>
              </span>
            </div>
          </>
        ) : (
          <p className="m-0 rounded-[10px] bg-[var(--cva-surface-muted)] px-3 py-2 text-[12.5px] text-[var(--cva-label-2)]">
            Decisions are closed for this listing. A new Content Vault iteration reopens it for review.
          </p>
        )}

        {review.history.length > 0 && (
          <div className="mt-4 border-t border-[var(--cva-hairline)] pt-3.5">
            <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--cva-label-3)]">Review History ({review.history.length})</p>
            <ol className="m-0 mt-2 max-h-[140px] list-none space-y-2 overflow-y-auto p-0 pr-1">
              {review.history.map(h => (
                <li key={h.id} className="rounded-[10px] border border-[var(--cva-hairline)] bg-[var(--cva-surface-muted)] px-3 py-2 text-[12.5px]">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <StatusPill status={h.decision} />
                    <span className="font-mono text-[10.5px] tabular-nums text-[var(--cva-label-3)]">{h.reviewer} ({h.role}) · {fmt(h.timestamp)}</span>
                  </div>
                  <p className="m-0 mt-1">{h.note}</p>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  )
}

/* ──────────────────── Final Approval gate ──────────────────── */

export interface ContentNote { section: 'content' | 'listing'; field?: string; note: string }

export function VaultGate({
  counts, contentNotes, onAddContentNote, onRemoveContentNote, fields, busy, blocked, onFinalApprove, onFinalRework, itemId, children,
}: {
  counts: Record<SlotFilter, number>
  contentNotes: ContentNote[]
  onAddContentNote: (n: ContentNote) => void
  onRemoveContentNote: (i: number) => void
  fields: Array<[string, string]>
  busy: boolean
  blocked: boolean
  onFinalApprove: () => void
  onFinalRework: () => void
  itemId: string
  children?: ReactNode
}) {
  const [field, setField] = useState(fields[0]?.[0] ?? 'title')
  const [draft, setDraft] = useState('')
  const sendBack = counts.rework + counts.rejected + contentNotes.length
  const allApproved = counts.all > 0 && counts.approved === counts.all
  const canApprove = !busy && !blocked && allApproved && contentNotes.length === 0
  const pct = (n: number) => `${counts.all ? (n / counts.all) * 100 : 0}%`
  const add = () => {
    if (draft.trim().length < 3) return
    onAddContentNote(field === 'listing' ? { section: 'listing', note: draft.trim() } : { section: 'content', field, note: draft.trim() })
    setDraft('')
  }

  const approveHint = blocked
    ? 'Blocked until the Final Rework is re-approved in the Content Vault'
    : contentNotes.length
      ? 'Remove the content notes or send them as a Final Rework first'
      : !allApproved
        ? `Approve every incoming slot first (${counts.approved}/${counts.all} approved)`
        : 'Place the images and lock the listing'

  return (
    <div className="cva cva-panel p-4" data-testid={`cva-gate-${itemId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-[12.5px] font-semibold">Final Approval gate</p>
        <p className="m-0 font-mono text-[11px] tabular-nums text-[var(--cva-label-2)]">
          {counts.approved} approved · {counts.rework} rework · {counts.rejected} rejected · {counts.in_review} waiting
        </p>
      </div>
      <div className="cva-meter mt-2" aria-hidden>
        <span className="cva-dot-approved" style={{ width: pct(counts.approved) }} />
        <span className="cva-dot-rework" style={{ width: pct(counts.rework) }} />
        <span className="cva-dot-rejected" style={{ width: pct(counts.rejected) }} />
      </div>
      <p className="m-0 mt-2 text-[12px] text-[var(--cva-label-2)]">
        Same rule as the Content Vault: every slot gets its own decision. All slots Approved unlocks <b>Final Approval</b>; any Rework or Rejected slot (with its note) goes back to the Content Vault as a <b>Final Rework</b>.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <select value={field} onChange={e => setField(e.target.value)} aria-label="Content field" className="cva-input !w-auto px-2 py-2 text-[13px]">
          {fields.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && add()}
          placeholder="Note on listing content or the whole listing"
          aria-label="Content note"
          className="cva-input !w-auto min-w-[160px] flex-1 px-3 py-2 text-[13px]"
        />
        <button type="button" className="cva-chip !px-3 !py-1.5 !text-[12px] inline-flex items-center gap-1" disabled={draft.trim().length < 3} onClick={add}><MessageSquarePlus size={14} />Add</button>
      </div>
      {contentNotes.length > 0 && (
        <ul className="m-0 mt-2 list-none space-y-1 p-0">
          {contentNotes.map((n, i) => (
            <li key={i} className="flex items-start justify-between gap-2 rounded-[10px] bg-[var(--cva-red-soft)] px-2.5 py-1.5 text-[12.5px] text-[var(--cva-red-ink)]">
              <span><b>{n.section === 'content' ? `Content · ${n.field}` : 'Listing'}</b> — {n.note}</span>
              <button type="button" aria-label="Remove note" onClick={() => onRemoveContentNote(i)}><Trash2 size={13} /></button>
            </li>
          ))}
        </ul>
      )}
      {children}

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button type="button" className="cva-btn cva-btn-rework h-[42px] text-[12.5px]" disabled={busy || sendBack === 0} onClick={onFinalRework} data-testid={`cva-final-rework-${itemId}`}>
          <RotateCcw size={15} />Final Rework{sendBack ? ` (${sendBack})` : ''} → Vault
        </button>
        <button type="button" className="cva-btn cva-btn-approve h-[42px] text-[12.5px]" disabled={!canApprove} title={approveHint} onClick={onFinalApprove} data-testid={`cva-final-approve-${itemId}`}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}Final Approval
        </button>
      </div>
      {!canApprove && !busy && <p className="m-0 mt-2 text-[11.5px] text-[var(--cva-label-3)]">{approveHint}</p>}
    </div>
  )
}
