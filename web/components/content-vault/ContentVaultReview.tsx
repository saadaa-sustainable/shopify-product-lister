'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ExternalLink,
  Globe,
  LayoutGrid,
  Loader2,
  Lock,
  Maximize2,
  MessageSquarePlus,
  PanelLeft,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import PageHero from '@/components/kit/PageHero'
import { VaultApprovalGrid, type GridApprovalItem, type ListingGateSummary, type PinnedSlotPreview } from './vault-approvals/VaultApprovalGrid'
import { VaultApprovalLightbox } from './vault-approvals/VaultApprovalLightbox'
import { VaultGate, VaultQueue, VaultReviewBox, type ContentNote, type QueueSlot } from './vault-approvals/VaultSlotReview'
import { WebsitePreviewPanel, type WebsitePreviewListing } from './vault-approvals/WebsitePreviewPanel'
import { summarizeStatuses } from './vault-approvals/pdp-index'
import {
  noteRequiredMessage,
  useMultiListingSlotReviews,
  type ApprovalChannel,
  type BorderActionTone,
  type ListingSlotDescriptor,
  type SlotDecision,
  type SlotFilter,
  type SlotReview,
} from './vault-approvals/status'

// Stage 3 — Lister UI Canvas.
// Default landing view: Full-Width / Full-Screen Pending Approval Grid showing ALL pending-for-approval
// E-Com images at once (Lifestyle hidden for now), with multi-select (checkboxes, Shift+Click range,
// Select All, Multi-select mode) and a lower-side bulk moderation dock. Clicking any image opens the
// Full-Screen Single-Image Approval Lightbox with lower-side controls and action-colored border
// animations. Users can switch seamlessly between "All Images Grid" and "PDP Canvas" with 100% synced state.

type Status = 'pending_review' | 'approved' | 'rejected' | 'superseded'
type CanvasViewMode = 'grid' | 'website' | 'canvas'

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
    channel?: ApprovalChannel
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
  ['pending_review', 'Listings waiting'],
  ['rejected', 'Sent to rework'],
  ['approved', 'Uploaded to Shopify'],
  ['all', 'All listings'],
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
const subChannel = (s: Sub): ApprovalChannel => (s.payload.channel === 'lifestyle' ? 'lifestyle' : 'ecom')

function Img({ src, alt, className, fit = 'cover' }: { src?: string; alt: string; className: string; fit?: 'cover' | 'contain' }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken || !isRealUrl(src)) {
    return <div className={`${className} flex items-center justify-center p-1 text-center text-[10px] text-[var(--k-mute)]`}>{alt}</div>
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" className={`${className} ${fit === 'contain' ? 'object-contain' : 'object-cover'}`} onError={() => setBroken(true)} />
}

interface SlotView { position: number; src?: string; label: string; incoming?: Media; keepsLive: boolean }

function buildSlots(s: Sub): SlotView[] {
  if (s.payload.channel === 'lifestyle') {
    return [...s.payload.media]
      .sort((a, b) => a.position - b.position)
      .map(m => ({ position: m.position, src: m.previewUrl ?? m.url, label: m.slotCode, incoming: m, keepsLive: false }))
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
}

function incomingQueueSlots(s: Sub): QueueSlot[] {
  return buildSlots(s)
    .filter(x => x.incoming)
    .map(x => ({
      position: x.position,
      slotCode: x.incoming!.slotCode,
      src: x.src,
      version: x.incoming!.version,
      deltaE00: x.incoming!.deltaE00,
    }))
}

function buildReworkItemsForSub(s: Sub, reviews: Map<number, SlotReview>, contentNotes: ContentNote[] = []): ReworkItem[] {
  const lifestyle = subChannel(s) === 'lifestyle'
  const items: ReworkItem[] = incomingQueueSlots(s).flatMap(q => {
    const r = reviews.get(q.position)
    if (!r || (r.status !== 'rework' && r.status !== 'rejected')) return []
    const base = r.note || (r.status === 'rejected' ? 'Rejected by Final Approver.' : 'Rework requested by Final Approver.')
    return [
      {
        section: lifestyle ? ('lifestyle' as const) : ('ecom' as const),
        position: q.position,
        slotCode: q.slotCode,
        note: r.status === 'rejected' ? `Rejected — ${base}` : base,
      },
    ]
  })
  return [...items, ...contentNotes.map(n => ({ section: n.section, field: n.field, note: n.note }))]
}

type ReviewStyle = 'vault' | 'classic'
const STYLE_KEY = 'lister:cv-review-style'

function Canvas({
  s,
  busy,
  onFinalApprove,
  onFinalRework,
  reviews,
  counts,
  onDecidePositions,
  onResetPositions,
  autoAdvance,
  onAutoAdvance,
  targetKind,
}: {
  s: Sub
  busy: boolean
  onFinalApprove: () => void
  onFinalRework: (items: ReworkItem[]) => void
  reviews: Map<number, SlotReview>
  counts: Record<SlotFilter, number>
  onDecidePositions: (positions: number[], decision: SlotDecision, note: string, batch?: boolean) => string | null
  onResetPositions: (positions: number[]) => void
  autoAdvance: boolean
  onAutoAdvance: (v: boolean) => void
  targetKind?: string
}) {
  const channel: ApprovalChannel = subChannel(s)
  const lifestyle = channel === 'lifestyle'
  const slots = useMemo(() => buildSlots(s), [s])
  const queueSlots = useMemo<QueueSlot[]>(
    () => slots.filter(x => x.incoming).map(x => ({ position: x.position, slotCode: x.incoming!.slotCode, src: x.src, version: x.incoming!.version, deltaE00: x.incoming!.deltaE00 })),
    [slots],
  )
  const firstIncoming = slots.find(x => x.incoming)?.position ?? 1
  const [sel, setSel] = useState(firstIncoming)
  const [notes, setNotes] = useState<ReworkItem[]>([])
  const [draft, setDraft] = useState('')
  const [field, setField] = useState('title')
  const [contentDraft, setContentDraft] = useState('')
  const [showAudit, setShowAudit] = useState(false)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)
  const [stageBurst, setStageBurst] = useState<{ tone: BorderActionTone; seq: number } | null>(null)
  const stageBurstRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stageSeqRef = useRef(0)

  const pending = s.status === 'pending_review'
  const editable = pending
  const selected = slots.find(x => x.position === sel) ?? slots[0]
  const flagged = new Map<number, string>()
  for (const r of s.status === 'rejected' ? s.reworkItems ?? [] : notes) if (r.position) flagged.set(r.position, r.note)
  const blocked = (s.blockers?.length ?? 0) > 0 || s.problems.length > 0
  const p = s.payload.product

  useEffect(() => () => {
    if (stageBurstRef.current) clearTimeout(stageBurstRef.current)
  }, [])

  const triggerStageBurst = useCallback((tone: BorderActionTone) => {
    if (stageBurstRef.current) clearTimeout(stageBurstRef.current)
    stageSeqRef.current += 1
    setStageBurst({ tone, seq: stageSeqRef.current })
    stageBurstRef.current = setTimeout(() => {
      setStageBurst(null)
      stageBurstRef.current = null
    }, 700)
  }, [])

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
  const [filter, setFilter] = useState<SlotFilter>('in_review')
  const [checked, setChecked] = useState<number[]>([])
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

  const openFullscreenAt = (pos?: number) => {
    const targetPos = pos ?? (selected?.incoming ? selected.position : queueSlots[0]?.position)
    if (!targetPos) return
    setSel(targetPos)
    setFullscreenOpen(true)
  }

  const decideSlots = (positions: number[], d: SlotDecision, note: string, opts?: { batch?: boolean; skipAutoAdvance?: boolean }): string | null => {
    const batch = opts?.batch ?? false
    const err = onDecidePositions(positions, d, note, batch)
    if (err) return err
    triggerStageBurst(d)
    if (batch) setChecked([])
    else if (!opts?.skipAutoAdvance && autoAdvance && queueSlots.length > 1) {
      const next = queueSlots.find(q => q.position !== positions[0] && reviews.get(q.position)?.status === 'in_review')
      if (next) setSel(next.position)
    }
    return null
  }

  const resetSlots = (positions: number[]) => {
    onResetPositions(positions)
    triggerStageBurst('reset')
  }

  const sendVaultRework = () => {
    onFinalRework(buildReworkItemsForSub(s, reviews, contentNotes))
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

  const selectedReview = selected?.incoming ? reviews.get(selected.position) : undefined
  const stageTone: BorderActionTone | 'in_review' = stageBurst ? stageBurst.tone : selectedReview?.status ?? 'in_review'
  // Zero artificial blockers: once all incoming images are approved, Final Approver can finalize & upload to Shopify directly.
  const canFinalApprove = !busy && counts.all > 0 && counts.approved === counts.all && contentNotes.length === 0
  const finalReworkCount = counts.rework + counts.rejected + contentNotes.length

  return (
    <article className="k-panel rounded-[22px] border border-[var(--k-line)] bg-[var(--k-paper)] p-4 sm:p-5" data-testid={`cv-canvas-${s.itemId}`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${STATUS_TONE[s.status]}`}>
              {s.locked && <Lock size={11} className="mr-1 inline" />}
              {STATUS_LABEL[s.status]}
            </span>
            <span className="rounded-full border border-[var(--k-line)] px-2 py-0.5 text-[11px] font-semibold text-[var(--k-ink-3)]">
              {lifestyle ? '02 Lifestyle · Editorial' : '01 E-Com · 15-slot PDP'}
            </span>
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

      {s.blockers?.map(b => <p key={b} className="m-0 mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-[12.5px] text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">Advisory note: {b} (non-blocking — you can still Final Approve to upload directly).</p>)}
      {s.problems.map(x => <p key={x.message} className="m-0 mt-2 text-[12.5px] text-rose-700">{x.message}</p>)}
      {s.lastError && <p className="m-0 mt-2 text-[12.5px] text-rose-700">Last Final Approval attempt failed: {s.lastError}</p>}

      {/* Listing canvas: as it will look live, with action-colored animated frame + fullscreen trigger */}
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <div
            key={`stage-${stageBurst?.seq ?? 'steady'}`}
            className="cva cva-border-frame"
            data-tone={stageTone}
            data-burst={stageBurst ? 'true' : 'false'}
            data-testid={`cv-stage-frame-${s.itemId}`}
          >
            <div
              className={`cva-border-inner group relative bg-[var(--k-bg)] ${queueSlots.length > 0 ? 'cursor-zoom-in' : ''}`}
              onClick={() => queueSlots.length > 0 && openFullscreenAt(selected?.incoming ? selected.position : queueSlots[0].position)}
            >
              <Img src={selected?.src} alt={selected?.label ?? ''} className="aspect-[3/4] w-full" fit="contain" />
              <span className="absolute left-2.5 top-2.5 rounded-md bg-black/65 px-2 py-0.5 font-mono text-[11px] font-semibold text-white backdrop-blur-sm">
                {pad(selected?.position ?? 1)} · {selected?.label}{selected?.incoming?.version ? ` · v${selected.incoming.version}` : ''}
              </span>
              {queueSlots.length > 0 && (
                <button
                  type="button"
                  onClick={e => { e.stopPropagation(); openFullscreenAt(selected?.incoming ? selected.position : queueSlots[0].position) }}
                  aria-label="Open full-screen approval"
                  title="Open full-screen approval"
                  className="absolute right-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1 text-[11.5px] font-semibold text-white backdrop-blur-sm transition hover:bg-black"
                  data-testid={`cv-stage-fs-${s.itemId}`}
                >
                  <Maximize2 size={12} />
                  <span>Full screen</span>
                </button>
              )}
              {selected && flagged.has(selected.position) && (
                <span
                  className={`absolute inset-x-2.5 bottom-2.5 rounded-md px-2.5 py-1 text-[12px] font-medium backdrop-blur-sm ${
                    selectedReview?.status === 'rejected'
                      ? 'bg-red-600/92 text-white'
                      : 'bg-amber-500/95 text-[#1c1002]'
                  }`}
                >
                  {selectedReview?.status === 'rejected' ? 'Rejected' : 'Rework'}: {flagged.get(selected.position)}
                </span>
              )}
            </div>
          </div>

          <div className={`mt-2 grid gap-1.5 ${lifestyle ? 'grid-cols-4 sm:grid-cols-6' : 'grid-cols-8 sm:grid-cols-[repeat(15,minmax(0,1fr))]'}`}>
            {slots.map(x => {
              const slotStatus = vault ? reviews.get(x.position)?.status : undefined
              const isFlagged = flagged.has(x.position)
              return (
                <button
                  key={x.position}
                  type="button"
                  onClick={() => setSel(x.position)}
                  onDoubleClick={() => x.incoming && openFullscreenAt(x.position)}
                  title={`${pad(x.position)} · ${x.label}`}
                  className={`relative overflow-hidden rounded-md border ${sel === x.position ? 'border-[var(--k-ink)] ring-2 ring-[var(--k-ink)]' : 'border-[var(--k-line)]'} ${x.keepsLive ? 'opacity-60' : ''}`}
                  data-testid={`cv-slot-${s.itemId}-${x.position}`}
                >
                  <Img src={x.src} alt={pad(x.position)} className="aspect-[3/4] w-full" />
                  {vault && slotStatus === 'approved' && (
                    <span className="cva absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white"><span className="cva-dot-approved block h-full w-full rounded-full" /></span>
                  )}
                  {vault && slotStatus === 'rework' && (
                    <span className="cva absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white"><span className="cva-dot-rework block h-full w-full rounded-full" /></span>
                  )}
                  {((vault && slotStatus === 'rejected') || (!vault && isFlagged)) && (
                    <span className="cva absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white"><span className="cva-dot-rejected block h-full w-full rounded-full" /></span>
                  )}
                  <span className="absolute inset-x-0 bottom-0 bg-black/45 text-center font-mono text-[9px] text-white">{pad(x.position)}</span>
                </button>
              )
            })}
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
              onOpenFullscreen={pos => openFullscreenAt(pos)}
              checked={checked}
              onChecked={setChecked}
              onBatch={(d, note) => decideSlots(checked, d, note, { batch: true })}
              editable={editable}
              colourName={s.payload.variant.colourName}
              colourHex={s.payload.variant.colourHex}
              channel={channel}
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
              channel={channel}
              index={stepIdx}
              total={stepList.length}
              onPrev={() => step(-1)}
              onNext={() => step(1)}
              onOpenFullscreen={() => openFullscreenAt(sel)}
              onDecide={(d, note) => decideSlots([sel], d, note)}
              onReset={() => resetSlots([sel])}
              autoAdvance={autoAdvance}
              onAutoAdvance={onAutoAdvance}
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
              blocked={false}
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

      {/* Full-Screen Approval Lightbox (all buttons at lower side + action-colored border animation) */}
      <VaultApprovalLightbox
        open={fullscreenOpen}
        onClose={() => setFullscreenOpen(false)}
        slots={queueSlots}
        selectedPosition={sel}
        onSelectPosition={setSel}
        reviews={reviews}
        counts={counts}
        channel={channel}
        sku={p.externalSku}
        productTitle={s.product.title}
        colourName={s.payload.variant.colourName}
        colourHex={s.payload.variant.colourHex}
        editable={editable}
        autoAdvance={autoAdvance}
        onAutoAdvance={onAutoAdvance}
        onDecide={(pos, d, note) => decideSlots([pos], d, note, { skipAutoAdvance: true })}
        onReset={pos => resetSlots([pos])}
        canFinalApprove={canFinalApprove}
        finalReworkCount={finalReworkCount}
        busy={busy}
        onFinalApprove={pending ? onFinalApprove : undefined}
        onFinalRework={pending ? sendVaultRework : undefined}
        targetKind={targetKind}
        itemId={s.itemId}
      />
    </article>
  )
}

export default function ContentVaultReview() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('pending_review')
  const [viewMode, setViewMode] = useState<CanvasViewMode>('grid')
  const [websiteFocusKey, setWebsiteFocusKey] = useState<string | null>(null)
  const [gridStatusFilter, setGridStatusFilter] = useState<SlotFilter>('in_review')
  const [fullScreenGrid, setFullScreenGrid] = useState(false)
  const [autoAdvance, setAutoAdvance] = useState(true)
  const [gridLightbox, setGridLightbox] = useState<{ idempotencyKey: string; position: number } | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)

  const openWebsitePreviewFor = useCallback((idempotencyKey: string) => {
    setFullScreenGrid(false)
    setGridLightbox(null)
    setWebsiteFocusKey(idempotencyKey)
    setViewMode('website')
  }, [])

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

  const decideServer = useCallback(
    async (s: Sub, body: Record<string, unknown>, done: string): Promise<boolean> => {
      setBusyKey(s.idempotencyKey)
      setFlash(null)
      const r = await fetch('/api/content-vault/inbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idempotencyKey: s.idempotencyKey, ...body }),
      })
      const j = await r.json().catch(() => ({}))
      setBusyKey(null)
      setFlash(r.ok ? done : `Could not complete: ${j.error ?? r.status}`)
      await load()
      return r.ok
    },
    [load],
  )

  // Show E-Com listings only for approval right now (Lifestyle hidden for now).
  const subs = useMemo(
    () => (data?.submissions ?? []).filter(s => subChannel(s) === 'ecom'),
    [data?.submissions],
  )
  const counts: Record<Tab, number> = {
    pending_review: subs.filter(s => s.status === 'pending_review').length,
    approved: subs.filter(s => s.status === 'approved').length,
    rejected: subs.filter(s => s.status === 'rejected').length,
    all: subs.length,
  }
  const byStatus = tab === 'all' ? subs : subs.filter(s => s.status === tab)

  // Live submissions only — zero sample/test listings. Listings arrive here only after
  // approval inside Content Vault via the backend pipeline.
  const activePool = useMemo(() => byStatus, [byStatus])

  const descriptors = useMemo<ListingSlotDescriptor[]>(
    () =>
      activePool.map(s => ({
        idempotencyKey: s.idempotencyKey,
        serverStatus: s.status,
        incoming: incomingQueueSlots(s).map(q => ({ position: q.position, version: q.version })),
        flaggedPositions: (s.reworkItems ?? []).flatMap(r => (r.position ? [r.position] : [])),
        rejectedPositions: (s.reworkItems ?? []).flatMap(r =>
          r.position && /^Rejected\s*[—-]/i.test(r.note) ? [r.position] : [],
        ),
      })),
    [activePool],
  )

  const { reviewsByKey, countsByKey, decideMany, resetMany } = useMultiListingSlotReviews(descriptors, 0)
  const reviewer = useMemo(
    () => ({ name: data?.you?.name || 'Final Approver', role: data?.you?.role || 'Final Approver' }),
    [data?.you?.name, data?.you?.role],
  )

  const visibleSubs = byStatus

  // Flat list of every incoming image across the active listings, ordered strictly by Shopify website index (#01 → #15).
  const gridItems = useMemo<GridApprovalItem[]>(() => {
    const out: GridApprovalItem[] = []
    for (const s of activePool) {
      const ch = subChannel(s)
      const reviews = reviewsByKey.get(s.idempotencyKey) ?? new Map<number, SlotReview>()
      const editable = s.status === 'pending_review'
      for (const q of incomingQueueSlots(s)) {
        out.push({
          key: `${s.idempotencyKey}::${q.position}`,
          idempotencyKey: s.idempotencyKey,
          itemId: s.itemId,
          position: q.position,
          slotCode: q.slotCode,
          src: q.src,
          version: q.version,
          deltaE00: q.deltaE00,
          channel: ch,
          sku: s.payload.product.sku,
          vaultSku: s.payload.product.externalSku,
          productTitle: s.product.title,
          colourName: s.payload.variant.colourName,
          colourHex: s.payload.variant.colourHex,
          review: reviews.get(q.position) ?? { status: 'in_review', history: [] },
          editable,
        })
      }
    }
    return out
  }, [activePool, reviewsByKey])

  // Single source of truth for top-level Pending / Approved / Rework / Rejected image totals.
  const imageTotals = useMemo(() => summarizeStatuses(gridItems), [gridItems])
  const isLiveShopify = data?.target?.kind === 'shopify-live'

  const triggerFinalApprove = useCallback(
    (s: Sub) => {
      void decideServer(
        s,
        { action: 'final_approve', force: true },
        isLiveShopify
          ? `${s.product.title}: Final Approved and uploaded directly to Shopify in exact #01–#15 website order.`
          : `${s.product.title}: Final Approval granted. Listing locked as publish-ready.`,
      ).then(ok => {
        if (ok) openWebsitePreviewFor(s.idempotencyKey)
      })
    },
    [openWebsitePreviewFor, decideServer, isLiveShopify],
  )

  const triggerFinalRework = useCallback(
    (s: Sub, items: ReworkItem[]) => {
      void decideServer(
        s,
        { action: 'final_rework', items },
        `${s.product.title}: Final Rework sent back to the Content Vault (${items.length} ${items.length === 1 ? 'note' : 'notes'}).`,
      )
    },
    [decideServer],
  )

  const listingGates = useMemo<ListingGateSummary[]>(
    () =>
      activePool.map(s => {
        const reviews = reviewsByKey.get(s.idempotencyKey) ?? new Map<number, SlotReview>()
        const c = countsByKey.get(s.idempotencyKey) ?? { in_review: 0, approved: 0, rework: 0, rejected: 0, all: 0 }
        const advisoryNotes = [...(s.blockers ?? []), ...s.problems.map(p => p.message)]
        const liveByPos = new Map(s.liveAtSubmit.map(l => [l.position, l]))
        const pinnedSlots: PinnedSlotPreview[] = [2, 15].map(pos => {
          const live = liveByPos.get(pos)
          return {
            position: pos,
            src: live && isRealUrl(live.src) ? live.src : undefined,
            label: pos === 2 ? 'Model Specs Card' : 'GSM & Care Infographic',
          }
        })
        return {
          idempotencyKey: s.idempotencyKey,
          itemId: s.itemId,
          sku: s.payload.product.sku,
          vaultSku: s.payload.product.externalSku,
          productTitle: s.product.title,
          colourName: s.payload.variant.colourName,
          colourHex: s.payload.variant.colourHex,
          channel: subChannel(s),
          counts: c,
          editable: s.status === 'pending_review',
          busy: busyKey === s.idempotencyKey,
          advisoryNotes: advisoryNotes.length ? advisoryNotes : undefined,
          pinnedSlots,
          onFinalApprove: () => triggerFinalApprove(s),
          onFinalRework: () => triggerFinalRework(s, buildReworkItemsForSub(s, reviews)),
          onOpenWebsitePreview: () => openWebsitePreviewFor(s.idempotencyKey),
        }
      }),
    [activePool, reviewsByKey, countsByKey, busyKey, triggerFinalApprove, triggerFinalRework, openWebsitePreviewFor],
  )

  // Website Preview listings: combines current active pool (with live per-image approvals) AND
  // every server-side Final Approved listing (Uploaded to Shopify) so post-approval previews
  // stay visible immediately after approval and after Shopify upload.
  const websitePreviewListings = useMemo<WebsitePreviewListing[]>(() => {
    const merged: Sub[] = []
    const seen = new Set<string>()
    for (const s of activePool) {
      if (!seen.has(s.idempotencyKey)) {
        seen.add(s.idempotencyKey)
        merged.push(s)
      }
    }
    for (const s of subs) {
      if (s.status === 'approved' && !seen.has(s.idempotencyKey)) {
        seen.add(s.idempotencyKey)
        merged.push(s)
      }
    }
    return merged.map(s => {
      const incoming = incomingQueueSlots(s)
      const reviews = reviewsByKey.get(s.idempotencyKey)
      const mediaByPos = new Map(s.payload.media.map(m => [m.position, m]))
      const slots = incoming.map(q => {
        const rawStatus =
          s.status === 'approved'
            ? 'approved'
            : reviews?.get(q.position)?.status ?? 'in_review'
        return {
          position: q.position,
          slotCode: q.slotCode,
          src: isRealUrl(q.src) ? q.src : undefined,
          altText: mediaByPos.get(q.position)?.altText || q.slotCode,
          version: q.version,
          deltaE00: q.deltaE00,
          status: rawStatus,
        }
      })
      const liveByPos = new Map(s.liveAtSubmit.map(l => [l.position, l]))
      const pinnedSlots = [2, 15].map(pos => {
        const live = liveByPos.get(pos)
        return {
          position: pos,
          src: live && isRealUrl(live.src) ? live.src : undefined,
          label: pos === 2 ? 'Model Specs Card' : 'GSM & Care Infographic',
        }
      })
      const baseCounts = countsByKey.get(s.idempotencyKey) ?? {
        in_review: s.status === 'approved' ? 0 : slots.length,
        approved: s.status === 'approved' ? slots.length : 0,
        rework: 0,
        rejected: 0,
        all: slots.length,
      }
      const counts =
        s.status === 'approved'
          ? { in_review: 0, approved: slots.length, rework: 0, rejected: 0, all: slots.length }
          : baseCounts
      return {
        idempotencyKey: s.idempotencyKey,
        itemId: s.itemId,
        sku: s.payload.product.sku,
        vaultSku: s.payload.product.externalSku,
        productTitle: s.product.title,
        handle: s.product.handle,
        collection: s.payload.product.collection,
        fabric: s.payload.product.fabric,
        gsm: s.payload.product.gsm,
        descriptionNote: s.payload.product.descriptionNote,
        colourName: s.payload.variant.colourName,
        colourHex: s.payload.variant.colourHex,
        serverStatus: s.status,
        adminUrl: s.receipt?.adminUrl && isRealUrl(s.receipt.adminUrl) ? s.receipt.adminUrl : undefined,
        slots,
        pinnedSlots,
        counts,
        editable: s.status === 'pending_review',
        busy: busyKey === s.idempotencyKey,
        onFinalApprove: s.status === 'pending_review' ? () => triggerFinalApprove(s) : undefined,
      }
    })
  }, [
    activePool,
    subs,
    reviewsByKey,
    countsByKey,
    busyKey,
    triggerFinalApprove,
  ])

  const websiteApprovedTotal = useMemo(
    () => websitePreviewListings.reduce((acc, l) => acc + l.counts.approved, 0),
    [websitePreviewListings],
  )

  const handleGridDecide = useCallback(
    (targetItems: GridApprovalItem[], decision: SlotDecision, note: string): string | null => {
      const batch = targetItems.length > 1
      if (!note.trim()) {
        const msg = noteRequiredMessage(decision, batch)
        if (msg) return msg
      }
      decideMany(
        targetItems.map(t => ({ idempotencyKey: t.idempotencyKey, position: t.position })),
        decision,
        note,
        reviewer.name,
        reviewer.role,
      )
      return null
    },
    [decideMany, reviewer],
  )

  const handleGridReset = useCallback(
    (targetItems: GridApprovalItem[]) => {
      resetMany(targetItems.map(t => ({ idempotencyKey: t.idempotencyKey, position: t.position })))
    },
    [resetMany],
  )

  // Active listing for the single-image full-screen lightbox opened from the landing grid.
  const lightboxSub = gridLightbox ? activePool.find(s => s.idempotencyKey === gridLightbox.idempotencyKey) ?? null : null
  const lightboxSlots = useMemo(() => (lightboxSub ? incomingQueueSlots(lightboxSub) : []), [lightboxSub])
  const lightboxReviews = lightboxSub ? reviewsByKey.get(lightboxSub.idempotencyKey) ?? new Map<number, SlotReview>() : new Map<number, SlotReview>()
  const lightboxCounts = lightboxSub
    ? countsByKey.get(lightboxSub.idempotencyKey) ?? { in_review: 0, approved: 0, rework: 0, rejected: 0, all: 0 }
    : { in_review: 0, approved: 0, rework: 0, rejected: 0, all: 0 }
  const lightboxCanApprove = Boolean(
    lightboxSub &&
      lightboxSub.status === 'pending_review' &&
      busyKey !== lightboxSub.idempotencyKey &&
      lightboxCounts.all > 0 &&
      lightboxCounts.approved === lightboxCounts.all,
  )
  const lightboxReworkCount = lightboxCounts.rework + lightboxCounts.rejected

  const decideForSub = useCallback(
    (idempotencyKey: string, positions: number[], decision: SlotDecision, note: string, batch = false): string | null => {
      if (!note.trim()) {
        const msg = noteRequiredMessage(decision, batch)
        if (msg) return msg
      }
      decideMany(
        positions.map(position => ({ idempotencyKey, position })),
        decision,
        note,
        reviewer.name,
        reviewer.role,
      )
      return null
    },
    [decideMany, reviewer],
  )

  const resetForSub = useCallback(
    (idempotencyKey: string, positions: number[]) => {
      resetMany(positions.map(position => ({ idempotencyKey, position })))
    },
    [resetMany],
  )

  return (
    <div
      className={`k-root mx-auto flex flex-col gap-4 p-4 sm:p-6 ${
        viewMode === 'grid' ? 'w-full max-w-none' : viewMode === 'website' ? 'w-full max-w-[1440px]' : 'max-w-[1240px]'
      }`}
    >
      <PageHero
        kicker="Content Vault → Lister → Shopify"
        glyph="image"
        title="UI Canvas · Universal approval"
        count={imageTotals.in_review}
        text={
          <>
            E-Com images from Content Vault are segmented by SKU in exact Shopify website upload order (#01–#15). Multi-select or review full-screen with lower-side controls and action-colored borders, inspect the live saadaa.in layout in Website Preview, and finalize to upload directly to Shopify.
            {data && <> Target: <b>{data.target.kind === 'fixture' ? 'stand-in galleries (no Shopify)' : data.target.label}</b>.</>}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="cva-mode" role="group" aria-label="Canvas view mode" data-testid="cv-view-switch">
              <button
                type="button"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                className="inline-flex items-center gap-1"
                data-testid="cv-view-grid"
              >
                <LayoutGrid size={12} />All Images Grid
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'website'}
                onClick={() => { setFullScreenGrid(false); setViewMode('website') }}
                className="inline-flex items-center gap-1"
                data-testid="cv-view-website"
              >
                <Globe size={12} />Website Preview
                {websiteApprovedTotal > 0 && (
                  <span
                    className="ml-0.5 rounded-full bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-emerald-700 dark:text-emerald-300"
                    data-testid="cv-view-website-count"
                  >
                    {websiteApprovedTotal}
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'canvas'}
                onClick={() => { setFullScreenGrid(false); setViewMode('canvas') }}
                className="inline-flex items-center gap-1"
                data-testid="cv-view-canvas"
              >
                <PanelLeft size={12} />PDP Canvas
              </button>
            </span>
            <button type="button" className="k-btn" onClick={() => void load()}><RefreshCw size={15} />Refresh</button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="k-tabs" role="tablist" aria-label="Listing status">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`k-tab ${tab === id ? 'on' : ''}`}
              onClick={() => {
                setTab(id)
                setGridStatusFilter(id === 'pending_review' ? 'in_review' : 'all')
              }}
            >
              {label} <span className="tabular-nums opacity-70">{counts[id]}</span>
            </button>
          ))}
        </div>
      </div>

      {flash && <p className="m-0 rounded-xl border border-[var(--k-line)] bg-[var(--k-paper)] px-4 py-2 text-[13px] text-[var(--k-ink)]" role="status">{flash}</p>}
      {error && <p className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-[13px] text-rose-800">{error}</p>}
      {!data && !error && <p className="text-[13px] text-[var(--k-mute)]">Loading…</p>}

      {/* DEFAULT LANDING VIEW: SKU-Segmented Shopify Website Index Grid with Multi-Select */}
      {viewMode === 'grid' && (activePool.length > 0 || !!data || !!error) && (
        <VaultApprovalGrid
          items={gridItems}
          statusFilter={gridStatusFilter}
          onStatusFilter={setGridStatusFilter}
          channelFilter="ecom"
          showChannelFilter={false}
          fullScreenGrid={fullScreenGrid}
          onToggleFullScreenGrid={() => setFullScreenGrid(v => !v)}
          onOpenImage={item => setGridLightbox({ idempotencyKey: item.idempotencyKey, position: item.position })}
          onDecideItems={handleGridDecide}
          onResetItems={handleGridReset}
          listingGates={listingGates}
          targetKind={data?.target?.kind}
          onOpenWebsitePreview={key => {
            if (key) openWebsitePreviewFor(key)
            else {
              setFullScreenGrid(false)
              setGridLightbox(null)
              setViewMode('website')
            }
          }}
          lightboxOpen={Boolean(gridLightbox)}
        />
      )}

      {/* POST-APPROVAL WEBSITE PREVIEW PANEL: Exact saadaa.in 2-Col PDP Grid & Mobile Swipe Reflection */}
      {viewMode === 'website' && (
        <WebsitePreviewPanel
          listings={websitePreviewListings}
          focusedKey={websiteFocusKey}
          onFocusChange={setWebsiteFocusKey}
          onBackToApprovalGrid={() => setViewMode('grid')}
          targetKind={data?.target?.kind}
        />
      )}

      {/* SECONDARY VIEW: PDP Canvas per Listing */}
      {viewMode === 'canvas' && (
        <>
          {data && visibleSubs.length === 0 && (
            <p className="rounded-[20px] border border-dashed border-[var(--k-line)] p-8 text-center text-[13.5px] text-[var(--k-mute)]">
              {tab === 'pending_review' ? 'Nothing waiting in UI Canvas yet. E-Com images approved in Content Vault arrive here automatically.' : 'Nothing here yet.'}
            </p>
          )}
          {visibleSubs.map(s => (
            <Canvas
              key={s.idempotencyKey}
              s={s}
              busy={busyKey === s.idempotencyKey}
              reviews={reviewsByKey.get(s.idempotencyKey) ?? new Map()}
              counts={countsByKey.get(s.idempotencyKey) ?? { in_review: 0, approved: 0, rework: 0, rejected: 0, all: 0 }}
              onDecidePositions={(positions, d, note, batch) => decideForSub(s.idempotencyKey, positions, d, note, batch)}
              onResetPositions={positions => resetForSub(s.idempotencyKey, positions)}
              autoAdvance={autoAdvance}
              onAutoAdvance={setAutoAdvance}
              onFinalApprove={() => triggerFinalApprove(s)}
              onFinalRework={items => triggerFinalRework(s, items)}
              targetKind={data?.target?.kind}
            />
          ))}
        </>
      )}

      {/* Full-Screen Single-Image Approval Lightbox opened from Landing Grid / Full-Screen Grid */}
      {lightboxSub && gridLightbox && (
        <VaultApprovalLightbox
          open
          onClose={() => setGridLightbox(null)}
          slots={lightboxSlots}
          selectedPosition={gridLightbox.position}
          onSelectPosition={pos => setGridLightbox(prev => (prev ? { ...prev, position: pos } : null))}
          reviews={lightboxReviews}
          counts={lightboxCounts}
          channel={subChannel(lightboxSub)}
          sku={lightboxSub.payload.product.externalSku}
          productTitle={lightboxSub.product.title}
          colourName={lightboxSub.payload.variant.colourName}
          colourHex={lightboxSub.payload.variant.colourHex}
          editable={lightboxSub.status === 'pending_review'}
          autoAdvance={autoAdvance}
          onAutoAdvance={setAutoAdvance}
          onDecide={(pos, d, note) => decideForSub(lightboxSub.idempotencyKey, [pos], d, note, false)}
          onReset={pos => resetForSub(lightboxSub.idempotencyKey, [pos])}
          canFinalApprove={lightboxCanApprove}
          finalReworkCount={lightboxReworkCount}
          busy={busyKey === lightboxSub.idempotencyKey}
          onFinalApprove={lightboxSub.status === 'pending_review' ? () => triggerFinalApprove(lightboxSub) : undefined}
          onFinalRework={
            lightboxSub.status === 'pending_review'
              ? () => triggerFinalRework(lightboxSub, buildReworkItemsForSub(lightboxSub, lightboxReviews))
              : undefined
          }
          targetKind={data?.target?.kind}
          itemId={lightboxSub.itemId}
        />
      )}
    </div>
  )
}
