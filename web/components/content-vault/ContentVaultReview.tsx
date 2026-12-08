'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, ExternalLink, Loader2, Lock, MessageSquarePlus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import PageHero from '@/components/kit/PageHero'
import { VaultGate, VaultQueue, VaultReviewBox, type ContentNote, type QueueSlot } from './vault-approvals/VaultSlotReview'
import { sampleSubmission, SAMPLE_KEY } from './vault-approvals/sample'
import { noteRequiredMessage, useSlotReviews, type SlotDecision, type SlotFilter } from './vault-approvals/status'

// Stage 3 — Lister UI Canvas. Each card is one listing (style × colour = one Shopify product),
// laid out the way the product page will look: hero, 15-slot gallery, listing content.
// The Final Approver either grants Final Approval (images placed, listing locked publish-ready)
// or raises a Final Rework with notes on exact slots / sections / content fields, which loops the
// listing back to the Content Vault. All rework and iterations happen in the Vault.

type Status = 'pending_review' | 'approved' | 'rejected' | 'superseded'

interface Media {
  position: number
  slotCode: string
  vaultAssetId: string
  url?: string
  attachmentFile?: string
  previewUrl?: string
  altText: string
  preserveExisting?: boolean
  deltaE00?: number
  version?: number
}

interface ReworkItem { section: 'ecom' | 'lifestyle' | 'content' | 'listing'; position?: number; slotCode?: string; field?: string; note: string }
interface AuditEvent { at: string; actor: string; role: string; action: string; target?: string; note?: string; version?: number }

interface Sub {
  idempotencyKey: string
  itemId: string
  status: Status
  payload: {
    product: { sku: string; externalSku: string; title: string; fabric?: string; gsm?: string; descriptionNote?: string; collection?: string }
    variant: { colourName: string; colourHex: string }
    media: Media[]
    approval: { approvals: Array<{ approvedBy: string; approvedAt: string }> }
    allowPartial?: boolean
    channel?: 'ecom' | 'lifestyle'
  }
  product: { id: string; handle: string; title: string }
  liveAtSubmit: Array<{ position: number; id: string; src: string }>
  submittedAt: string
  decidedAt?: string
  decidedBy?: string
  decidedRole?: string
  note?: string
  lastError?: string
  locked?: boolean
  blockers?: string[]
  reworkItems?: ReworkItem[]
  audit?: AuditEvent[]
  problems: Array<{ message: string }>
  receipt?: { adminUrl?: string; placements: Array<{ position: number; action: string }> } | null
}

interface Data {
  submissions: Sub[]
  target: { kind: string; label: string }
  reviewMode: string
  you?: { name: string; role: string }
}

type Tab = 'pending_review' | 'approved' | 'rejected' | 'all'
const TABS: Array<[Tab, string]> = [
  ['pending_review', 'In Lister · waiting'],
  ['rejected', 'Final Rework'],
  ['approved', 'Final Approved'],
  ['all', 'All'],
]

const STATUS_LABEL: Record<Status, string> = {
  pending_review: 'In Lister · waiting for Final Approval',
  approved: 'Final Approved · locked',
  rejected: 'Final Rework · back in Content Vault',
  superseded: 'Replaced by a newer Vault iteration',
}

const STATUS_TONE: Record<Status, string> = {
  pending_review: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100',
  approved: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100',
  rejected: 'bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-100',
  superseded: 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
}

const ACTION_LABEL: Record<string, string> = {
  vault_approved: 'Approved in Content Vault',
  received: 'Arrived in Lister',
  final_rework_requested: 'Final Rework requested',
  final_approved: 'Final Approval',
  superseded: 'Replaced',
}

const CONTENT_FIELDS: Array<[string, string]> = [
  ['title', 'Title'],
  ['fabric', 'Fabric'],
  ['gsm', 'GSM'],
  ['description', 'Description'],
  ['listing', 'Whole listing'],
]

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '')
const isRealUrl = (u?: string) => !!u && (u.startsWith('/') || (/^https?:\/\//.test(u) && !/\.test(\/|$)/.test(new URL(u).hostname + '/')))
const pad = (n: number) => String(n).padStart(2, '0')

function Img({ src, alt, className, fit = 'cover' }: { src?: string; alt: string; className: string; fit?: 'cover' | 'contain' }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken || !isRealUrl(src)) {
    return <div className={`${className} flex items-center justify-center p-1 text-center text-[10px] text-[var(--k-mute)]`}>{alt}</div>
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" className={`${className} ${fit === 'contain' ? 'object-contain' : 'object-cover'}`} onError={() => setBroken(true)} />
}

interface SlotView { position: number; src?: string; label: string; incoming?: Media; keepsLive: boolean }

function useSlots(s: Sub): SlotView[] {
  return useMemo(() => {
    if (s.payload.channel === 'lifestyle') {
      return [...s.payload.media].sort((a, b) => a.position - b.position).map(m => ({ position: m.position, src: m.previewUrl ?? m.url, label: m.slotCode, incoming: m, keepsLive: false }))
    }
    const byPos = new Map(s.payload.media.map(m => [m.position, m]))
    const live = new Map(s.liveAtSubmit.map(l => [l.position, l]))
    return Array.from({ length: 15 }, (_, i) => i + 1).map(pos => {
      const m = byPos.get(pos)
      const keeps = !m || !!m.preserveExisting
      return {
        position: pos,
        src: keeps ? live.get(pos)?.src : m?.previewUrl ?? m?.url,
        label: keeps ? (live.get(pos) ? 'Live (kept)' : 'Empty') : m!.slotCode,
        incoming: keeps ? undefined : m,
        keepsLive: keeps,
      }
    })
  }, [s])
}

type ReviewStyle = 'vault' | 'classic'
const STYLE_KEY = 'lister:cv-review-style'

function Canvas({ s, busy, onFinalApprove, onFinalRework, reviewer }: { s: Sub; busy: boolean; onFinalApprove: () => void; onFinalRework: (items: ReworkItem[]) => void; reviewer: { name: string; role: string } }) {
  const lifestyle = s.payload.channel === 'lifestyle'
  const slots = useSlots(s)
  const firstIncoming = slots.find(x => x.incoming)?.position ?? 1
  const [sel, setSel] = useState(firstIncoming)
  const [notes, setNotes] = useState<ReworkItem[]>([])
  const [draft, setDraft] = useState('')
  const [field, setField] = useState('title')
  const [contentDraft, setContentDraft] = useState('')
  const [showAudit, setShowAudit] = useState(false)
  const pending = s.status === 'pending_review'
  const selected = slots.find(x => x.position === sel) ?? slots[0]
  const flagged = new Map<number, string>()
  for (const r of s.status === 'rejected' ? s.reworkItems ?? [] : notes) if (r.position) flagged.set(r.position, r.note)
  const blocked = (s.blockers?.length ?? 0) > 0 || s.problems.length > 0
  const p = s.payload.product

  // Vault-style approvals (default): the Content Vault Admin Approval Center, per incoming slot.
  // 'classic' keeps the original Final Rework notes panel exactly as it was.
  const [style, setStyle] = useState<ReviewStyle>('vault')
  useEffect(() => {
    const saved = window.localStorage.getItem(STYLE_KEY)
    if (saved === 'classic' || saved === 'vault') setStyle(saved)
  }, [])
  const chooseStyle = (v: ReviewStyle) => {
    setStyle(v)
    try { window.localStorage.setItem(STYLE_KEY, v) } catch { /* ignore */ }
  }
  const vault = style === 'vault'
  const queueSlots = useMemo<QueueSlot[]>(
    () => slots.filter(x => x.incoming).map(x => ({ position: x.position, slotCode: x.incoming!.slotCode, src: x.src, version: x.incoming!.version, deltaE00: x.incoming!.deltaE00 })),
    [slots],
  )
  const flaggedPositions = useMemo(() => (s.reworkItems ?? []).flatMap(r => (r.position ? [r.position] : [])), [s.reworkItems])
  const { reviews, counts, decide, reset, editable } = useSlotReviews({ idempotencyKey: s.idempotencyKey, serverStatus: s.status, incoming: queueSlots, flaggedPositions })
  const [filter, setFilter] = useState<SlotFilter>('in_review')
  const [checked, setChecked] = useState<number[]>([])
  const [autoAdvance, setAutoAdvance] = useState(true)
  const [contentNotes, setContentNotes] = useState<ContentNote[]>([])
  const stepList = (() => {
    const filtered = queueSlots.filter(q => filter === 'all' || reviews.get(q.position)?.status === filter)
    return filtered.some(q => q.position === sel) ? filtered : queueSlots
  })()
  const stepIdx = Math.max(0, stepList.findIndex(q => q.position === sel))
  const step = (d: -1 | 1) => {
    if (stepList.length <= 1) return
    setSel(stepList[(stepIdx + d + stepList.length) % stepList.length].position)
  }
  const decideSlots = (positions: number[], d: SlotDecision, note: string, batch = false): string | null => {
    if (!note.trim()) {
      const msg = noteRequiredMessage(d, batch)
      if (msg) return msg
    }
    decide(positions, d, note, reviewer.name, reviewer.role)
    if (batch) setChecked([])
    else if (autoAdvance && queueSlots.length > 1) {
      const next = queueSlots.find(q => q.position !== positions[0] && reviews.get(q.position)?.status === 'in_review')
      if (next) setSel(next.position)
    }
    return null
  }
  const sendVaultRework = () => {
    const items: ReworkItem[] = queueSlots.flatMap(q => {
      const r = reviews.get(q.position)
      if (!r || (r.status !== 'rework' && r.status !== 'rejected')) return []
      const base = r.note || (r.status === 'rejected' ? 'Rejected by Final Approver.' : 'Rework requested by Final Approver.')
      return [{ section: lifestyle ? 'lifestyle' as const : 'ecom' as const, position: q.position, slotCode: q.slotCode, note: r.status === 'rejected' ? `Rejected — ${base}` : base }]
    })
    onFinalRework([...items, ...contentNotes.map(n => ({ section: n.section, field: n.field, note: n.note }))])
  }
  if (vault && pending) {
    for (const [pos, r] of reviews) if ((r.status === 'rework' || r.status === 'rejected') && r.note) flagged.set(pos, r.note)
  }

  const addSlotNote = () => {
    if (!selected?.incoming || draft.trim().length < 3) return
    setNotes(n => [...n.filter(x => x.position !== selected.position), { section: lifestyle ? 'lifestyle' : 'ecom', position: selected.position, slotCode: selected.incoming!.slotCode, note: draft.trim() }])
    setDraft('')
  }
  const addContentNote = () => {
    if (contentDraft.trim().length < 3) return
    setNotes(n => [...n, field === 'listing' ? { section: 'listing', note: contentDraft.trim() } : { section: 'content', field, note: contentDraft.trim() }])
    setContentDraft('')
  }

  return (
    <article className="k-panel rounded-[22px] border border-[var(--k-line)] bg-[var(--k-paper)] p-4 sm:p-5" data-testid={`cv-canvas-${s.itemId}`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${STATUS_TONE[s.status]}`}>
              {s.locked && <Lock size={11} className="mr-1 inline" />}
              {STATUS_LABEL[s.status]}
            </span>
            <span className="rounded-full border border-[var(--k-line)] px-2 py-0.5 text-[11px] font-semibold text-[var(--k-ink-3)]">{lifestyle ? 'Lifestyle (test section)' : 'E-Com · 15-slot PDP'}</span>
            <span className="font-mono text-[11px] text-[var(--k-mute)]">Vault {p.sku} → {p.externalSku}</span>
            <span className="cva-mode" role="group" aria-label="Review style">
              <button type="button" aria-pressed={vault} onClick={() => chooseStyle('vault')} data-testid={`cva-style-vault-${s.itemId}`}>Vault approvals</button>
              <button type="button" aria-pressed={!vault} onClick={() => chooseStyle('classic')} data-testid={`cva-style-classic-${s.itemId}`}>Classic</button>
            </span>
          </div>
          <p className="m-0 mt-1 text-[12.5px] text-[var(--k-mute)]">
            Arrived {fmt(s.submittedAt)}
            {s.decidedAt && <> · {s.status === 'approved' ? 'Final Approval' : s.status === 'rejected' ? 'Final Rework' : 'Closed'} by {s.decidedBy}{s.decidedRole ? ` (${s.decidedRole})` : ''} · {fmt(s.decidedAt)}</>}
          </p>
        </div>
        {s.receipt?.adminUrl && isRealUrl(s.receipt.adminUrl) && (
          <a className="k-btn" href={s.receipt.adminUrl} target="_blank" rel="noreferrer"><ExternalLink size={15} />Shopify</a>
        )}
      </header>

      {s.blockers?.map(b => <p key={b} className="m-0 mt-2 rounded-lg bg-rose-50 px-3 py-1.5 text-[12.5px] text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">Final Approval blocked: {b}</p>)}
      {s.problems.map(x => <p key={x.message} className="m-0 mt-2 text-[12.5px] text-rose-700">{x.message}</p>)}
      {s.lastError && <p className="m-0 mt-2 text-[12.5px] text-rose-700">Last Final Approval attempt failed: {s.lastError}</p>}

      {/* Listing canvas: as it will look live */}
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <div className="relative overflow-hidden rounded-2xl border border-[var(--k-line)] bg-[var(--k-bg)]">
            <Img src={selected?.src} alt={selected?.label ?? ''} className="aspect-[3/4] w-full" fit="contain" />
            <span className="absolute left-2 top-2 rounded-md bg-black/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
              {pad(selected?.position ?? 1)} · {selected?.label}{selected?.incoming?.version ? ` · v${selected.incoming.version}` : ''}
            </span>
            {selected && flagged.has(selected.position) && (
              <span className="absolute inset-x-2 bottom-2 rounded-md bg-rose-600/90 px-2 py-1 text-[12px] text-white">Rework: {flagged.get(selected.position)}</span>
            )}
          </div>
          <div className={`mt-2 grid gap-1.5 ${lifestyle ? 'grid-cols-6' : 'grid-cols-8 sm:grid-cols-[repeat(15,minmax(0,1fr))]'}`}>
            {slots.map(x => (
              <button
                key={x.position}
                type="button"
                onClick={() => setSel(x.position)}
                title={`${pad(x.position)} · ${x.label}`}
                className={`relative overflow-hidden rounded-md border ${sel === x.position ? 'border-[var(--k-ink)] ring-2 ring-[var(--k-ink)]' : 'border-[var(--k-line)]'} ${x.keepsLive ? 'opacity-60' : ''}`}
                data-testid={`cv-slot-${s.itemId}-${x.position}`}
              >
                <Img src={x.src} alt={pad(x.position)} className="aspect-[3/4] w-full" />
                {flagged.has(x.position) && <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-rose-600 ring-2 ring-white" />}
                {vault && !flagged.has(x.position) && reviews.get(x.position)?.status === 'approved' && <span className="cva absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white"><span className="cva-dot-approved block h-full w-full rounded-full" /></span>}
                <span className="absolute inset-x-0 bottom-0 bg-black/45 text-center font-mono text-[9px] text-white">{pad(x.position)}</span>
              </button>
            ))}
          </div>
          {vault && (
            <VaultQueue
              slots={queueSlots}
              reviews={reviews}
              counts={counts}
              filter={filter}
              onFilter={setFilter}
              selected={sel}
              onSelect={setSel}
              checked={checked}
              onChecked={setChecked}
              onBatch={(d, note) => decideSlots(checked, d, note, true)}
              editable={editable}
              colourName={s.payload.variant.colourName}
              colourHex={s.payload.variant.colourHex}
              itemId={s.itemId}
            />
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div>
            <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--k-brown)]">{p.collection ?? 'SAADAA'}</p>
            <h3 className="m-0 mt-1 text-[22px] font-semibold leading-tight text-[var(--k-ink)]">{s.product.title}</h3>
            <p className="m-0 mt-2 flex items-center gap-2 text-[13.5px] text-[var(--k-ink-3)]">
              <span className="inline-block h-4 w-4 rounded-full border border-black/10" style={{ background: s.payload.variant.colourHex }} />
              {s.payload.variant.colourName}
            </p>
            {(p.fabric || p.gsm) && <p className="m-0 mt-2 text-[13.5px] text-[var(--k-ink-3)]">{[p.fabric, p.gsm].filter(Boolean).join(' · ')}</p>}
            {p.descriptionNote && <p className="m-0 mt-2 text-[13.5px] leading-relaxed text-[var(--k-ink-3)]">{p.descriptionNote}</p>}
          </div>

          {vault && (
            <VaultReviewBox
              key={sel}
              slot={queueSlots.find(q => q.position === sel)}
              review={reviews.get(sel)}
              sku={p.externalSku}
              colourName={s.payload.variant.colourName}
              colourHex={s.payload.variant.colourHex}
              index={stepIdx}
              total={stepList.length}
              onPrev={() => step(-1)}
              onNext={() => step(1)}
              onDecide={(d, note) => decideSlots([sel], d, note)}
              onReset={() => reset([sel])}
              autoAdvance={autoAdvance}
              onAutoAdvance={setAutoAdvance}
              editable={editable}
              itemId={s.itemId}
            />
          )}
          {vault && pending && (
            <VaultGate
              counts={counts}
              contentNotes={contentNotes}
              onAddContentNote={n => setContentNotes(x => [...x, n])}
              onRemoveContentNote={i => setContentNotes(x => x.filter((_, j) => j !== i))}
              fields={CONTENT_FIELDS}
              busy={busy}
              blocked={blocked}
              onFinalApprove={onFinalApprove}
              onFinalRework={sendVaultRework}
              itemId={s.itemId}
            />
          )}

          {!vault && pending && (
            <div className="rounded-2xl border border-[var(--k-line)] p-3">
              <p className="m-0 text-[12.5px] font-semibold text-[var(--k-ink)]">Final Rework notes</p>
              {selected?.incoming ? (
                <div className="mt-2 flex gap-2">
                  <input
                    value={draft}
                    onChange={e => setDraft(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && addSlotNote()}
                    placeholder={`Note for slot ${pad(selected.position)} · ${selected.incoming.slotCode}`}
                    aria-label="Slot note"
                    className="min-w-0 flex-1 rounded-xl border border-[var(--k-line)] bg-[var(--k-bg)] px-3 py-2 text-[13px] text-[var(--k-ink)]"
                    data-testid={`cv-slot-note-${s.itemId}`}
                  />
                  <button type="button" className="k-btn" disabled={draft.trim().length < 3} onClick={addSlotNote}><MessageSquarePlus size={15} />Slot</button>
                </div>
              ) : (
                <p className="m-0 mt-2 text-[12px] text-[var(--k-mute)]">Pick an incoming slot to note it (kept slots are not part of this transfer).</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <select value={field} onChange={e => setField(e.target.value)} aria-label="Content field" className="rounded-xl border border-[var(--k-line)] bg-[var(--k-bg)] px-2 py-2 text-[13px] text-[var(--k-ink)]">
                  {CONTENT_FIELDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <input
                  value={contentDraft}
                  onChange={e => setContentDraft(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addContentNote()}
                  placeholder="Note on listing content or the whole listing"
                  aria-label="Content note"
                  className="min-w-[160px] flex-1 rounded-xl border border-[var(--k-line)] bg-[var(--k-bg)] px-3 py-2 text-[13px] text-[var(--k-ink)]"
                />
                <button type="button" className="k-btn" disabled={contentDraft.trim().length < 3} onClick={addContentNote}><MessageSquarePlus size={15} />Add</button>
              </div>
              {notes.length > 0 && (
                <ul className="m-0 mt-2 list-none space-y-1 p-0">
                  {notes.map((n, i) => (
                    <li key={i} className="flex items-start justify-between gap-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[12.5px] text-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
                      <span><b>{n.position ? `${pad(n.position)} ${n.slotCode}` : n.section === 'content' ? `Content · ${n.field}` : 'Listing'}</b> — {n.note}</span>
                      <button type="button" aria-label="Remove note" onClick={() => setNotes(x => x.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="k-btn k-btn--k" disabled={busy || notes.length === 0} onClick={() => onFinalRework(notes)} data-testid={`cv-final-rework-${s.itemId}`}>
                  <RotateCcw size={15} />Final Rework{notes.length ? ` (${notes.length})` : ''} → Content Vault
                </button>
                <button
                  type="button"
                  className="k-btn k-btn--y"
                  disabled={busy || blocked || notes.length > 0}
                  title={notes.length ? 'Remove the rework notes or send them as a Final Rework first' : blocked ? 'Blocked until the Final Rework is re-approved in the Content Vault' : 'Place the images and lock the listing'}
                  onClick={onFinalApprove}
                  data-testid={`cv-final-approve-${s.itemId}`}
                >
                  {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}Final Approval
                </button>
              </div>
            </div>
          )}

          {s.status === 'rejected' && (s.reworkItems?.length ?? 0) > 0 && (
            <div className="rounded-2xl border border-rose-300 p-3">
              <p className="m-0 text-[12.5px] font-semibold text-rose-800 dark:text-rose-200">Sent back to Content Vault</p>
              <ul className="m-0 mt-1 list-none space-y-1 p-0 text-[12.5px] text-[var(--k-ink-3)]">
                {s.reworkItems!.map((n, i) => <li key={i}><b>{n.position ? `${pad(n.position)} ${n.slotCode}` : n.section === 'content' ? `Content · ${n.field}` : 'Listing'}</b> — {n.note}</li>)}
              </ul>
            </div>
          )}
          {s.status === 'approved' && (
            <p className="m-0 rounded-2xl bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">
              <Lock size={12} className="mr-1 inline" />Final approved and locked as publish-ready. A new Vault iteration reopens it for review.
            </p>
          )}

          <div>
            <button type="button" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[var(--k-ink-3)]" onClick={() => setShowAudit(v => !v)}>
              <ChevronDown size={14} className={showAudit ? 'rotate-180' : ''} />Audit trail ({s.audit?.length ?? 0})
            </button>
            {showAudit && (
              <ol className="m-0 mt-2 max-h-[260px] list-none space-y-1 overflow-auto p-0 text-[12px]" data-testid={`cv-audit-${s.itemId}`}>
                {(s.audit ?? []).map((e, i) => (
                  <li key={i} className="border-l-2 border-[var(--k-line)] pl-2 text-[var(--k-ink-3)]">
                    <span className="font-semibold text-[var(--k-ink)]">{ACTION_LABEL[e.action] ?? e.action}</span>
                    {e.target ? ` · ${e.target}` : ''}{e.version ? ` · v${e.version}` : ''} — {e.role}: {e.actor} · {fmt(e.at)}
                    {e.note ? <div className="text-[var(--k-mute)]">{e.note}</div> : null}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}

export default function ContentVaultReview() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('pending_review')
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)

  const load = useCallback(async () => {
    const r = await fetch('/api/content-vault/inbox', { cache: 'no-store' })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) setError(j.error ?? `HTTP ${r.status}`)
    else {
      setError(null)
      setData(j as Data)
    }
  }, [])

  // Live queue: new Vault iterations appear without a reload.
  useEffect(() => {
    void load()
    const id = setInterval(() => void load(), 10_000)
    return () => clearInterval(id)
  }, [load])

  const decide = async (s: Sub, body: Record<string, unknown>, done: string) => {
    setBusyKey(s.idempotencyKey)
    setFlash(null)
    const r = await fetch('/api/content-vault/inbox', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idempotencyKey: s.idempotencyKey, ...body }),
    })
    const j = await r.json().catch(() => ({}))
    setBusyKey(null)
    setFlash(r.ok ? done : `Could not complete: ${j.error ?? r.status}`)
    await load()
  }

  const subs = data?.submissions ?? []
  const counts: Record<Tab, number> = {
    pending_review: subs.filter(s => s.status === 'pending_review').length,
    approved: subs.filter(s => s.status === 'approved').length,
    rejected: subs.filter(s => s.status === 'rejected').length,
    all: subs.length,
  }
  const shown = tab === 'all' ? subs : subs.filter(s => s.status === tab)
  // Practice listing: whenever nothing live is waiting (or the feed can't be read), show a sample
  // listing so the Vault-style approval panel is always there to see and try. Local only.
  const [practiceSub] = useState(() => sampleSubmission() as unknown as Sub)
  const showPractice = (tab === 'pending_review' && counts.pending_review === 0 && (!!data || !!error))
  const practiceDone = (what: string) => {
    try { window.localStorage.removeItem(`lister:cv-slot-reviews:${SAMPLE_KEY}`) } catch { /* ignore */ }
    setFlash(`Practice listing: ${what} would be sent now. Nothing was sent; the practice listing has been reset.`)
    setPracticeRun(n => n + 1)
  }
  const [practiceRun, setPracticeRun] = useState(0)

  return (
    <div className="k-root mx-auto flex max-w-[1240px] flex-col gap-4 p-4 sm:p-6">
      <PageHero
        kicker="Content Vault → Lister"
        glyph="image"
        title="UI Canvas · Final approval"
        count={counts.pending_review || undefined}
        text={
          <>
            Listings approved in the Content Vault arrive here laid out as they will look live. As {data?.you?.role ?? 'Final Approver'}, grant <b>Final Approval</b> to place
            the images and lock the listing, or raise a <b>Final Rework</b> with notes on exact slots or content; it loops back to the Content Vault, where the fix is made, re-approved and synced back.
            {data && <> Writing to: <b>{data.target.kind === 'fixture' ? 'stand-in galleries (no Shopify)' : data.target.label}</b>.</>}
          </>
        }
        actions={<button type="button" className="k-btn" onClick={() => void load()}><RefreshCw size={15} />Refresh</button>}
      />

      <div className="k-tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`k-tab ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)}>
            {label} <span className="tabular-nums opacity-70">{counts[id]}</span>
          </button>
        ))}
      </div>

      {flash && <p className="m-0 rounded-xl border border-[var(--k-line)] bg-[var(--k-paper)] px-4 py-2 text-[13px] text-[var(--k-ink)]" role="status">{flash}</p>}
      {error && <p className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-[13px] text-rose-800">{error}</p>}
      {!data && !error && <p className="text-[13px] text-[var(--k-mute)]">Loading…</p>}
      {data && shown.length === 0 && (
        <p className="rounded-[20px] border border-dashed border-[var(--k-line)] p-8 text-center text-[13.5px] text-[var(--k-mute)]">
          {tab === 'pending_review' ? 'Nothing waiting. Listings approved in the Content Vault appear here automatically.' : 'Nothing here yet.'}
        </p>
      )}
      {showPractice && (
        <>
          <p className="m-0 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-[13px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100" data-testid="cv-practice-banner">
            <b>Practice listing.</b> No live listing is waiting, so here is a sample (SDJRT Beige) with the Content Vault approval panel. Try Approve, Rework and Reject per slot; nothing is sent to the Content Vault or Shopify. Real listings replace it as soon as they arrive.
          </p>
          <Canvas
            key={`practice-${practiceRun}`}
            s={practiceSub}
            busy={false}
            reviewer={{ name: data?.you?.name || 'Final Approver', role: data?.you?.role || 'Final Approver' }}
            onFinalApprove={() => practiceDone('Final Approval')}
            onFinalRework={items => practiceDone(`a Final Rework with ${items.length} ${items.length === 1 ? 'note' : 'notes'}`)}
          />
        </>
      )}
      {shown.map(s => (
        <Canvas
          key={s.idempotencyKey}
          s={s}
          busy={busyKey === s.idempotencyKey}
          reviewer={{ name: data?.you?.name || 'Final Approver', role: data?.you?.role || 'Final Approver' }}
          onFinalApprove={() => void decide(s, { action: 'final_approve' }, `${s.product.title}: Final Approval granted. Listing locked as publish-ready.`)}
          onFinalRework={items => void decide(s, { action: 'final_rework', items }, `${s.product.title}: Final Rework sent back to the Content Vault (${items.length} ${items.length === 1 ? 'note' : 'notes'}).`)}
        />
      ))}
    </div>
  )
}
