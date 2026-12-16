'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Check,
  CheckCircle2,
  CheckSquare,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Square,
  Undo2,
  X,
  XCircle,
} from 'lucide-react'
import {
  DELTA_PASS,
  FILTER_TABS,
  STATUS_LABEL,
  quickNotesForChannel,
  type ApprovalChannel,
  type BorderActionTone,
  type SlotDecision,
  type SlotFilter,
  type SlotReview,
} from './status'
import './vault-approvals.css'

const pad = (n: number) => String(n).padStart(2, '0')

export interface GridApprovalItem {
  key: string
  idempotencyKey: string
  itemId: string
  position: number
  slotCode: string
  src?: string
  version?: number
  deltaE00?: number
  channel: ApprovalChannel
  sku: string
  productTitle: string
  colourName: string
  colourHex: string
  review: SlotReview
  editable: boolean
}

export interface ListingGateSummary {
  idempotencyKey: string
  itemId: string
  sku: string
  colourName: string
  colourHex: string
  channel: ApprovalChannel
  counts: Record<SlotFilter, number>
  editable: boolean
  blocked: boolean
  busy: boolean
  onFinalApprove: () => void
  onFinalRework: () => void
}

export interface VaultApprovalGridProps {
  items: GridApprovalItem[]
  statusFilter: SlotFilter
  onStatusFilter: (f: SlotFilter) => void
  channelFilter?: 'all' | ApprovalChannel
  onChannelFilter?: (c: 'all' | ApprovalChannel) => void
  showChannelFilter?: boolean
  fullScreenGrid: boolean
  onToggleFullScreenGrid: () => void
  onOpenImage: (item: GridApprovalItem) => void
  onDecideItems: (items: GridApprovalItem[], decision: SlotDecision, note: string) => string | null
  onResetItems: (items: GridApprovalItem[]) => void
  listingGates: ListingGateSummary[]
  /** When single-image lightbox is open above full-screen grid, suppress grid Escape handler. */
  lightboxOpen?: boolean
}

function GridCardImage({ src, alt }: { src?: string; alt: string }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) {
    return (
      <div className="flex aspect-[3/4] w-full items-center justify-center bg-[var(--cva-surface-muted)] p-2 text-center font-mono text-[11px] text-[var(--cva-label-3)]">
        {alt}
      </div>
    )
  }
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setBroken(true)}
      className="aspect-[3/4] w-full object-cover"
    />
  )
}

export function VaultApprovalGrid({
  items,
  statusFilter,
  onStatusFilter,
  channelFilter = 'ecom',
  onChannelFilter,
  showChannelFilter = false,
  fullScreenGrid,
  onToggleFullScreenGrid,
  onOpenImage,
  onDecideItems,
  onResetItems,
  listingGates,
  lightboxOpen = false,
}: VaultApprovalGridProps) {
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [selectMode, setSelectMode] = useState(false)
  const [bulkNote, setBulkNote] = useState('')
  const [bulkError, setBulkError] = useState('')
  const [pendingBulkDecision, setPendingBulkDecision] = useState<Exclude<SlotDecision, 'approved'> | null>(null)
  const [cardBursts, setCardBursts] = useState<Record<string, { tone: BorderActionTone; seq: number }>>({})
  const lastClickedIdxRef = useRef<number | null>(null)
  const burstSeqRef = useRef(0)
  const bulkInputRef = useRef<HTMLInputElement>(null)

  const channelFiltered = useMemo(
    () => (channelFilter === 'all' ? items : items.filter(i => i.channel === channelFilter)),
    [items, channelFilter],
  )

  const statusCounts = useMemo(() => {
    const c: Record<SlotFilter, number> = { in_review: 0, approved: 0, rework: 0, rejected: 0, all: 0 }
    for (const item of channelFiltered) {
      c[item.review.status] += 1
      c.all += 1
    }
    return c
  }, [channelFiltered])

  const channelCounts = useMemo(() => {
    const matchStatus = (i: GridApprovalItem) => statusFilter === 'all' || i.review.status === statusFilter
    const scoped = items.filter(matchStatus)
    return {
      all: scoped.length,
      ecom: scoped.filter(i => i.channel === 'ecom').length,
      lifestyle: scoped.filter(i => i.channel === 'lifestyle').length,
    }
  }, [items, statusFilter])

  const visibleItems = useMemo(
    () => (statusFilter === 'all' ? channelFiltered : channelFiltered.filter(i => i.review.status === statusFilter)),
    [channelFiltered, statusFilter],
  )

  const visibleEditable = useMemo(() => visibleItems.filter(i => i.editable), [visibleItems])
  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys])
  const selectedItems = useMemo(() => items.filter(i => selectedSet.has(i.key) && i.editable), [items, selectedSet])
  const allVisibleSelected = visibleEditable.length > 0 && visibleEditable.every(i => selectedSet.has(i.key))
  const anySelectedDecided = selectedItems.some(i => i.review.status !== 'in_review')

  // Drop stale selection keys if items disappear on reload.
  useEffect(() => {
    const valid = new Set(items.filter(i => i.editable).map(i => i.key))
    setSelectedKeys(prev => {
      const next = prev.filter(k => valid.has(k))
      return next.length === prev.length ? prev : next
    })
  }, [items])

  // Lock body scroll when full-screen grid mode is active.
  useEffect(() => {
    if (!fullScreenGrid || typeof document === 'undefined') return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [fullScreenGrid])

  const triggerBursts = useCallback((keys: string[], tone: BorderActionTone) => {
    burstSeqRef.current += 1
    const seq = burstSeqRef.current
    setCardBursts(prev => {
      const next = { ...prev }
      for (const k of keys) next[k] = { tone, seq }
      return next
    })
    setTimeout(() => {
      setCardBursts(prev => {
        const next = { ...prev }
        for (const k of keys) {
          if (next[k]?.seq === seq) delete next[k]
        }
        return next
      })
    }, 700)
  }, [])

  const toggleSelectItem = useCallback(
    (item: GridApprovalItem, index: number, shiftKey: boolean) => {
      if (!item.editable) return
      if (shiftKey && lastClickedIdxRef.current !== null && lastClickedIdxRef.current !== index) {
        const lo = Math.min(lastClickedIdxRef.current, index)
        const hi = Math.max(lastClickedIdxRef.current, index)
        const rangeKeys = visibleItems
          .slice(lo, hi + 1)
          .filter(x => x.editable)
          .map(x => x.key)
        setSelectedKeys(prev => Array.from(new Set([...prev, ...rangeKeys])))
        lastClickedIdxRef.current = index
        return
      }
      lastClickedIdxRef.current = index
      setSelectedKeys(prev => (prev.includes(item.key) ? prev.filter(k => k !== item.key) : [...prev, item.key]))
    },
    [visibleItems],
  )

  const toggleSelectAllVisible = useCallback(() => {
    if (allVisibleSelected) {
      const visSet = new Set(visibleEditable.map(i => i.key))
      setSelectedKeys(prev => prev.filter(k => !visSet.has(k)))
    } else {
      setSelectedKeys(prev => Array.from(new Set([...prev, ...visibleEditable.map(i => i.key)])))
    }
  }, [allVisibleSelected, visibleEditable])

  // Keyboard shortcuts: Escape clears selection / exits full-screen grid, Cmd/Ctrl+A selects all visible.
  useEffect(() => {
    if (lightboxOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inField = Boolean(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT'))
      if (inField) return

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && (fullScreenGrid || selectMode || selectedKeys.length > 0)) {
        e.preventDefault()
        setSelectedKeys(visibleEditable.map(i => i.key))
        return
      }
      if (e.key === 'Escape') {
        if (selectedKeys.length > 0) {
          e.preventDefault()
          setSelectedKeys([])
        } else if (fullScreenGrid) {
          e.preventDefault()
          onToggleFullScreenGrid()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightboxOpen, fullScreenGrid, selectMode, selectedKeys.length, visibleEditable, onToggleFullScreenGrid])

  const runBulkDecision = (decision: SlotDecision, overrideNote?: string) => {
    if (selectedItems.length === 0) return
    const text = (overrideNote ?? bulkNote).trim()
    const err = onDecideItems(selectedItems, decision, text)
    if (err) {
      setBulkError(err)
      if (decision !== 'approved') setPendingBulkDecision(decision)
      requestAnimationFrame(() => bulkInputRef.current?.focus())
      return
    }
    triggerBursts(selectedItems.map(i => i.key), decision)
    setBulkNote('')
    setBulkError('')
    setPendingBulkDecision(null)
    setSelectedKeys([])
  }

  const runBulkReset = () => {
    if (selectedItems.length === 0) return
    onResetItems(selectedItems)
    triggerBursts(selectedItems.map(i => i.key), 'reset')
    setBulkError('')
    setPendingBulkDecision(null)
    setSelectedKeys([])
  }

  const quickApproveOne = (item: GridApprovalItem) => {
    if (!item.editable) return
    onDecideItems([item], 'approved', '')
    triggerBursts([item.key], 'approved')
    setSelectedKeys(prev => prev.filter(k => k !== item.key))
  }

  const appendBulkQuickNote = (text: string) => {
    setBulkError('')
    setBulkNote(prev => {
      const t = prev.trim()
      if (!t) return text
      if (t.includes(text)) return t
      return `${t} · ${text}`
    })
    requestAnimationFrame(() => bulkInputRef.current?.focus())
  }

  const quickNotes = quickNotesForChannel(channelFilter)
  const visibleGates = listingGates.filter(
    g => g.editable && (channelFilter === 'all' || g.channel === channelFilter),
  )

  const gridNode = (
    <section
      className="cva cva-grid-shell"
      data-fullscreen={fullScreenGrid ? 'true' : 'false'}
      data-testid="cva-landing-grid"
      aria-label="Pending approval images grid"
    >
      {/* Top Grid Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[var(--cva-hairline)] bg-[var(--cva-surface)] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Image approval status filter">
          {FILTER_TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.id}
              className="cva-tab"
              onClick={() => {
                onStatusFilter(tab.id)
                setSelectedKeys([])
                lastClickedIdxRef.current = null
              }}
              data-testid={`cva-grid-status-${tab.id}`}
            >
              <span>{tab.label}</span>
              <span className={`font-mono text-[11px] tabular-nums ${statusFilter === tab.id ? 'opacity-85' : 'text-[var(--cva-label-3)]'}`}>
                {statusCounts[tab.id]}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Optional channel filter (hidden while approval queue is E-Com only) */}
          {showChannelFilter && onChannelFilter && (
            <div className="inline-flex items-center rounded-full border border-[var(--cva-hairline)] bg-[var(--cva-surface-muted)] p-0.5" role="tablist" aria-label="Grid channel filter">
              {(
                [
                  ['all', 'All', channelCounts.all],
                  ['ecom', 'E-Com', channelCounts.ecom],
                  ['lifestyle', 'Lifestyle', channelCounts.lifestyle],
                ] as const
              ).map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={channelFilter === id}
                  onClick={() => {
                    onChannelFilter(id)
                    setSelectedKeys([])
                  }}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition ${
                    channelFilter === id
                      ? 'bg-[var(--cva-primary-bg)] text-[var(--cva-primary-ink)]'
                      : 'text-[var(--cva-label-2)] hover:text-[var(--cva-label)]'
                  }`}
                  data-testid={`cva-grid-channel-${id}`}
                >
                  <span>{label}</span>
                  <span className="font-mono text-[10.5px] tabular-nums opacity-75">{count}</span>
                </button>
              ))}
            </div>
          )}

          {visibleEditable.length > 0 && (
            <>
              <button
                type="button"
                aria-pressed={selectMode}
                onClick={() => setSelectMode(v => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition ${
                  selectMode
                    ? 'border-transparent bg-[var(--cva-primary-bg)] text-[var(--cva-primary-ink)]'
                    : 'border-[var(--cva-hairline)] bg-[var(--cva-surface)] text-[var(--cva-label)] hover:border-[var(--cva-accent)]'
                }`}
                data-testid="cva-grid-select-mode"
              >
                {selectMode ? <CheckSquare size={13} /> : <Square size={13} />}
                <span>Multi-select</span>
              </button>

              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="rounded-full border border-[var(--cva-hairline)] bg-[var(--cva-surface)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--cva-label)] transition hover:border-[var(--cva-accent)]"
                data-testid="cva-grid-select-all"
              >
                {allVisibleSelected ? `Clear (${visibleEditable.length})` : `Select all (${visibleEditable.length})`}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleFullScreenGrid}
            aria-pressed={fullScreenGrid}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cva-primary-bg)] px-3.5 py-1.5 text-[11.5px] font-semibold text-[var(--cva-primary-ink)] transition hover:opacity-90"
            data-testid="cva-grid-fullscreen-toggle"
          >
            {fullScreenGrid ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            <span>{fullScreenGrid ? 'Exit full screen' : 'Full screen grid'}</span>
          </button>
        </div>
      </div>

      {/* Compact Listing Final Approval / Final Rework Gate Strip */}
      {visibleGates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {visibleGates.map(g => {
            const allApproved = g.counts.all > 0 && g.counts.approved === g.counts.all
            const sendBack = g.counts.rework + g.counts.rejected
            const canApprove = !g.busy && !g.blocked && allApproved
            return (
              <div
                key={g.idempotencyKey}
                className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--cva-hairline)] bg-[var(--cva-surface)] px-3 py-2 text-[12px]"
                data-testid={`cva-grid-gate-${g.itemId}`}
              >
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <span className="h-2.5 w-2.5 rounded-full border border-black/20 dark:border-white/25" style={{ backgroundColor: g.colourHex }} />
                  <span>{g.sku} · {g.colourName}</span>
                  <span className="rounded-full bg-[var(--cva-surface-muted)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--cva-label-2)]">
                    {g.channel === 'lifestyle' ? 'Lifestyle' : 'E-Com'}
                  </span>
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--cva-label-2)]">
                  <span className="text-[var(--cva-green-ink)]">{g.counts.approved}/{g.counts.all}</span> approved
                  {g.counts.rework > 0 && <> · <span className="text-[var(--cva-orange-ink)]">{g.counts.rework} rework</span></>}
                  {g.counts.rejected > 0 && <> · <span className="text-[var(--cva-red-ink)]">{g.counts.rejected} rejected</span></>}
                </span>
                {sendBack > 0 && (
                  <button
                    type="button"
                    disabled={g.busy}
                    onClick={g.onFinalRework}
                    className="cva-btn cva-btn-rework h-[28px] px-2.5 text-[11px]"
                    title="Send flagged/rejected images back to Content Vault via backend pipeline"
                  >
                    <RotateCcw size={12} />Send Rework to Vault ({sendBack})
                  </button>
                )}
                {canApprove && (
                  <button
                    type="button"
                    disabled={g.busy}
                    onClick={g.onFinalApprove}
                    className="cva-btn cva-btn-approve h-[28px] px-3 text-[11px]"
                  >
                    {g.busy ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                    Final Approval
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Main All-At-Once Responsive Portrait Grid */}
      <div className={fullScreenGrid ? 'min-h-0 flex-1 overflow-y-auto pr-1 pb-28' : ''}>
        {visibleItems.length === 0 ? (
          <div className="cva-panel px-6 py-14 text-center">
            <p className="m-0 text-[16px] font-semibold">
              {statusFilter === 'in_review'
                ? 'All images have been reviewed!'
                : `No ${statusFilter === 'all' ? '' : STATUS_LABEL[statusFilter].toLowerCase() + ' '}images match this view`}
            </p>
            <p className="m-0 mt-1.5 text-[13px] text-[var(--cva-label-2)]">
              {statusCounts.all > 0
                ? `${statusCounts.approved} approved · ${statusCounts.rework} rework · ${statusCounts.rejected} rejected across ${statusCounts.all} image(s).`
                : 'Images approved in the Content Vault appear here automatically.'}
            </p>
            {statusFilter !== 'all' && statusCounts.all > 0 && (
              <button
                type="button"
                className="cva-chip mt-4 !px-4 !py-1.5 !text-[12px]"
                onClick={() => onStatusFilter('all')}
              >
                Show all {statusCounts.all} images
              </button>
            )}
          </div>
        ) : (
          <div
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7"
            data-testid="cva-grid-cards"
          >
            {visibleItems.map((item, idx) => {
              const checked = selectedSet.has(item.key)
              const burst = cardBursts[item.key]
              const tone: BorderActionTone | 'in_review' = burst ? burst.tone : item.review.status
              const deltaPass = typeof item.deltaE00 === 'number' && item.deltaE00 <= DELTA_PASS

              return (
                <article
                  key={item.key}
                  className="cva-grid-card group"
                  data-checked={checked ? 'true' : 'false'}
                  data-testid={`cva-grid-card-${item.itemId}-${item.position}`}
                >
                  <div
                    key={`card-frame-${burst?.seq ?? 'steady'}`}
                    className="cva-border-frame h-full"
                    data-tone={tone}
                    data-burst={burst ? 'true' : 'false'}
                  >
                    <div className="cva-border-inner flex h-full flex-col bg-[var(--cva-surface)]">
                      {/* Clickable Image Area */}
                      <div
                        className={`relative overflow-hidden bg-[var(--cva-surface-muted)] ${selectMode ? 'cursor-pointer' : 'cursor-zoom-in'}`}
                        onClick={e => {
                          if (selectMode || e.metaKey || e.ctrlKey || e.shiftKey) {
                            toggleSelectItem(item, idx, e.shiftKey)
                          } else {
                            onOpenImage(item)
                          }
                        }}
                      >
                        <GridCardImage src={item.src} alt={`${pad(item.position)} ${item.slotCode}`} />

                        {/* Top-left Multi-Select Checkbox */}
                        {item.editable && (
                          <button
                            type="button"
                            className={`cva-grid-select-btn absolute left-2 top-2 z-10 ${
                              checked || selectMode || selectedKeys.length > 0
                                ? 'opacity-100'
                                : 'opacity-85 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100'
                            }`}
                            aria-pressed={checked}
                            aria-label={checked ? `Deselect ${pad(item.position)} ${item.slotCode}` : `Select ${pad(item.position)} ${item.slotCode}`}
                            onClick={e => {
                              e.stopPropagation()
                              toggleSelectItem(item, idx, e.shiftKey)
                            }}
                            data-testid={`cva-grid-check-${item.itemId}-${item.position}`}
                          >
                            <Check size={14} strokeWidth={2.7} className={checked ? 'opacity-100' : 'opacity-45'} />
                          </button>
                        )}

                        {/* Top-right Channel & Status Badge */}
                        <div className="pointer-events-none absolute right-2 top-2 flex flex-col items-end gap-1">
                          <span className="rounded-full bg-black/68 px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-white backdrop-blur-sm">
                            {item.channel === 'lifestyle' ? 'Lifestyle' : 'E-Com'}
                          </span>
                          {item.review.status !== 'in_review' && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide shadow-md ${
                                item.review.status === 'approved'
                                  ? 'bg-[#22c55e] text-[#052e16]'
                                  : item.review.status === 'rework'
                                    ? 'bg-[#f59e0b] text-[#1c1002]'
                                    : 'bg-[#ef4444] text-white'
                              }`}
                            >
                              {STATUS_LABEL[item.review.status]}
                            </span>
                          )}
                        </div>

                        {/* Quick hover action pills at lower corner of image */}
                        <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                          {item.editable && item.review.status !== 'approved' ? (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation()
                                quickApproveOne(item)
                              }}
                              title="Quick approve"
                              aria-label={`Quick approve ${pad(item.position)} ${item.slotCode}`}
                              className="inline-flex h-7 items-center gap-1 rounded-full bg-[#22c55e] px-2.5 text-[11px] font-bold text-[#052e16] shadow-md transition hover:brightness-105"
                              data-testid={`cva-grid-quick-approve-${item.itemId}-${item.position}`}
                            >
                              <CheckCircle2 size={12} strokeWidth={2.5} />
                              <span>Approve</span>
                            </button>
                          ) : (
                            <span />
                          )}
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation()
                              onOpenImage(item)
                            }}
                            title="Open full-screen approval"
                            aria-label={`Open ${pad(item.position)} ${item.slotCode} full screen`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/72 text-white shadow-md backdrop-blur-sm transition hover:bg-black"
                            data-testid={`cva-grid-open-${item.itemId}-${item.position}`}
                          >
                            <Maximize2 size={12} />
                          </button>
                        </div>
                      </div>

                      {/* Compact Card Footer */}
                      <div className="flex flex-1 flex-col justify-between gap-1 px-2.5 py-2">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-[12px] font-semibold text-[var(--cva-label)]" title={`${pad(item.position)} · ${item.slotCode}`}>
                            <span className="font-mono text-[11px] text-[var(--cva-label-3)]">{pad(item.position)}</span> {item.slotCode}
                          </span>
                          {typeof item.deltaE00 === 'number' && (
                            <span className={`shrink-0 font-mono text-[10px] font-semibold tabular-nums ${deltaPass ? 'text-[var(--cva-green-ink)]' : 'text-[var(--cva-orange-ink)]'}`}>
                              ΔE {item.deltaE00.toFixed(1)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--cva-label-2)]">
                          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/20 dark:border-white/25" style={{ backgroundColor: item.colourHex }} />
                            <span className="truncate">{item.sku} · {item.colourName}</span>
                          </span>
                          {item.version ? <span className="shrink-0 font-mono text-[10px] text-[var(--cva-label-3)]">v{item.version}</span> : null}
                        </div>
                        {item.review.note && (item.review.status === 'rework' || item.review.status === 'rejected') && (
                          <p
                            className={`m-0 mt-0.5 truncate rounded-md px-2 py-0.5 text-[10.5px] font-medium ${
                              item.review.status === 'rejected'
                                ? 'bg-[var(--cva-red-soft)] text-[var(--cva-red-ink)]'
                                : 'bg-[var(--cva-orange-soft)] text-[var(--cva-orange-ink)]'
                            }`}
                            title={item.review.note}
                          >
                            {item.review.note}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      {/* Lower-Side Multi-Select Bulk Action Dock */}
      <AnimatePresence>
        {selectedItems.length > 0 && (
          <motion.div
            key="bulk-dock"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 18 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="cva-grid-bulk-dock px-3.5 py-3 sm:px-5"
            role="region"
            aria-label="Multi-select approval actions"
            data-testid="cva-grid-bulk-dock"
          >
            <div className="mx-auto flex max-w-[1360px] flex-col gap-2.5">
              {/* Row 1: Shared Review Note + Quick Note Chips */}
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={bulkInputRef}
                  type="text"
                  value={bulkNote}
                  onChange={e => {
                    setBulkNote(e.target.value)
                    if (bulkError) setBulkError('')
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && pendingBulkDecision && bulkNote.trim()) {
                      e.preventDefault()
                      runBulkDecision(pendingBulkDecision, bulkNote)
                    }
                  }}
                  placeholder={
                    pendingBulkDecision
                      ? `Type shared ${pendingBulkDecision === 'rework' ? 'rework' : 'rejection'} note for ${selectedItems.length} selected images and press Enter…`
                      : `Shared review note for ${selectedItems.length} selected image${selectedItems.length === 1 ? '' : 's'} (required for Rework / Reject)…`
                  }
                  aria-label="Multi-select review note"
                  data-error={bulkError ? 'true' : 'false'}
                  data-testid="cva-grid-bulk-note"
                  className="cva-fs-input h-[34px] min-w-[220px] flex-1 px-3 text-[12.5px]"
                />
                <div className="flex flex-wrap items-center gap-1">
                  {quickNotes.map(q => (
                    <button
                      key={q.label}
                      type="button"
                      className="cva-fs-chip"
                      onClick={() => appendBulkQuickNote(q.text)}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
              {bulkError && (
                <p role="alert" className="m-0 text-[11.5px] font-medium text-amber-300" data-testid="cva-grid-bulk-error">
                  {bulkError}
                </p>
              )}

              {/* Row 2: Selection Info + ALL Multi-Select Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-mono text-[12px] font-bold text-[#111111]"
                    data-testid="cva-grid-selected-count"
                  >
                    {selectedItems.length} selected
                  </span>
                  <button
                    type="button"
                    onClick={toggleSelectAllVisible}
                    className="cva-fs-pill h-8 px-3 text-[11.5px]"
                  >
                    {allVisibleSelected ? 'Deselect visible' : `Select all (${visibleEditable.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedKeys([])
                      setBulkError('')
                      setPendingBulkDecision(null)
                    }}
                    className="cva-fs-pill h-8 px-2.5 text-[11.5px]"
                    aria-label="Clear selection"
                  >
                    <X size={13} />
                    <span>Clear</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => runBulkDecision('approved')}
                    className="cva-btn cva-btn-approve h-9 px-4 text-[12px]"
                    data-testid="cva-grid-bulk-approve"
                  >
                    <CheckCircle2 size={15} strokeWidth={2.3} />
                    <span>Approve ({selectedItems.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runBulkDecision('rework')}
                    className="cva-btn cva-btn-rework h-9 px-4 text-[12px]"
                    data-testid="cva-grid-bulk-rework"
                  >
                    <RotateCcw size={15} strokeWidth={2.3} />
                    <span>Rework ({selectedItems.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runBulkDecision('rejected')}
                    className="cva-btn cva-btn-reject h-9 px-4 text-[12px]"
                    data-testid="cva-grid-bulk-reject"
                  >
                    <XCircle size={15} strokeWidth={2.3} />
                    <span>Reject ({selectedItems.length})</span>
                  </button>
                  {anySelectedDecided && (
                    <button
                      type="button"
                      onClick={runBulkReset}
                      className="cva-fs-pill h-9 px-3 text-[12px]"
                      data-testid="cva-grid-bulk-undo"
                    >
                      <Undo2 size={14} />
                      <span>Undo</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenImage(selectedItems[0])}
                    className="cva-fs-pill h-9 px-3 text-[12px]"
                    data-testid="cva-grid-bulk-inspect"
                  >
                    <Maximize2 size={13} />
                    <span>Full screen</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )

  if (fullScreenGrid && typeof document !== 'undefined' && document.body) {
    return createPortal(gridNode, document.body)
  }
  return gridNode
}
