'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Check,
  CheckCircle2,
  CheckSquare,
  Globe,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Pin,
  RotateCcw,
  Square,
  Undo2,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react'
import {
  SHOPIFY_PDP_SLOTS,
  getShopifySlotMeta,
  groupItemsBySku,
  summarizeStatuses,
} from './pdp-index'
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
  vaultSku?: string
  productTitle: string
  colourName: string
  colourHex: string
  review: SlotReview
  editable: boolean
}

export interface PinnedSlotPreview {
  position: number
  src?: string
  label: string
}

export interface ListingGateSummary {
  idempotencyKey: string
  itemId: string
  sku: string
  vaultSku?: string
  productTitle: string
  colourName: string
  colourHex: string
  channel: ApprovalChannel
  counts: Record<SlotFilter, number>
  editable: boolean
  busy: boolean
  /** Advisory warnings (never hard-block Final Approver from uploading to Shopify). */
  advisoryNotes?: string[]
  /** Live Shopify pinned slots (#02 Model Specs, #15 Infographic) kept in place on upload. */
  pinnedSlots?: PinnedSlotPreview[]
  onFinalApprove: () => void
  onFinalRework: () => void
  onOpenWebsitePreview?: () => void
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
  targetKind?: string
  onOpenWebsitePreview?: (idempotencyKey?: string) => void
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

type RenderSlotCell =
  | { kind: 'incoming'; item: GridApprovalItem; flatIndex: number }
  | { kind: 'pinned'; position: number; slotCode: string; title: string; segmentLabel: string; src?: string }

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
  targetKind,
  onOpenWebsitePreview,
  lightboxOpen = false,
}: VaultApprovalGridProps) {
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [selectedSku, setSelectedSku] = useState<string>('ALL')
  const [showPinnedPattern, setShowPinnedPattern] = useState(true)
  const [selectMode, setSelectMode] = useState(false)
  const [bulkNote, setBulkNote] = useState('')
  const [bulkError, setBulkError] = useState('')
  const [pendingBulkDecision, setPendingBulkDecision] = useState<Exclude<SlotDecision, 'approved'> | null>(null)
  const [cardBursts, setCardBursts] = useState<Record<string, { tone: BorderActionTone; seq: number }>>({})
  const lastClickedIdxRef = useRef<number | null>(null)
  const burstSeqRef = useRef(0)
  const bulkInputRef = useRef<HTMLInputElement>(null)

  const isLiveShopify = targetKind === 'shopify-live'

  const channelFiltered = useMemo(
    () => (channelFilter === 'all' ? items : items.filter(i => i.channel === channelFilter)),
    [items, channelFilter],
  )

  // All SKU sections across the current channel (for SKU filter bar + exact per-SKU badges).
  const allSkuSections = useMemo(() => groupItemsBySku(channelFiltered), [channelFiltered])

  // If the selected SKU disappears after reload, fall back cleanly to ALL.
  useEffect(() => {
    if (selectedSku !== 'ALL' && !allSkuSections.some(s => s.sku.toUpperCase() === selectedSku)) {
      setSelectedSku('ALL')
    }
  }, [selectedSku, allSkuSections])

  // Items scoped to the chosen SKU (or ALL SKUs).
  const skuScopedItems = useMemo(
    () =>
      selectedSku === 'ALL'
        ? channelFiltered
        : channelFiltered.filter(i => i.sku.toUpperCase() === selectedSku),
    [channelFiltered, selectedSku],
  )

  // Exact real-time counts guaranteed to satisfy in_review + approved + rework + rejected === all.
  const statusCounts = useMemo(() => summarizeStatuses(skuScopedItems), [skuScopedItems])

  const channelCounts = useMemo(() => {
    const matchStatus = (i: GridApprovalItem) => statusFilter === 'all' || i.review.status === statusFilter
    const scoped = items.filter(matchStatus)
    return {
      all: scoped.length,
      ecom: scoped.filter(i => i.channel === 'ecom').length,
      lifestyle: scoped.filter(i => i.channel === 'lifestyle').length,
    }
  }, [items, statusFilter])

  // Filter by approval status, then group by SKU with each colourway strictly ordered #01 → #15.
  const visibleItems = useMemo(() => {
    const filtered =
      statusFilter === 'all'
        ? skuScopedItems
        : skuScopedItems.filter(i => i.review.status === statusFilter)
    // Preserve SKU grouping order and exact Shopify position #01 → #15 order for Shift+Click ranges.
    return groupItemsBySku(filtered).flatMap(sec => sec.items)
  }, [skuScopedItems, statusFilter])

  const visibleIndexByKey = useMemo(() => {
    const map = new Map<string, number>()
    visibleItems.forEach((item, idx) => map.set(item.key, idx))
    return map
  }, [visibleItems])

  // Sections rendered in the grid: keep every SKU section visible (even if a filter narrows items)
  // when viewing that SKU, or show every SKU section that has matching items.
  const renderedSkuSections = useMemo(() => {
    const baseSections =
      selectedSku === 'ALL'
        ? allSkuSections
        : allSkuSections.filter(s => s.sku.toUpperCase() === selectedSku)
    return baseSections
      .map(sec => ({
        ...sec,
        visibleColourways: sec.colourways
          .map(cw => ({
            ...cw,
            visibleItems:
              statusFilter === 'all'
                ? cw.items
                : cw.items.filter(i => i.review.status === statusFilter),
          }))
          .filter(cw => cw.visibleItems.length > 0),
      }))
      .filter(sec => sec.visibleColourways.length > 0)
  }, [allSkuSections, selectedSku, statusFilter])

  const gateByKey = useMemo(
    () => new Map(listingGates.map(g => [g.idempotencyKey, g])),
    [listingGates],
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

  const toggleSelectGroup = useCallback((groupItems: GridApprovalItem[]) => {
    const editableKeys = groupItems.filter(i => i.editable).map(i => i.key)
    if (editableKeys.length === 0) return
    setSelectedKeys(prev => {
      const prevSet = new Set(prev)
      const allIn = editableKeys.every(k => prevSet.has(k))
      if (allIn) return prev.filter(k => !editableKeys.includes(k))
      return Array.from(new Set([...prev, ...editableKeys]))
    })
  }, [])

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

  // Build cells for one colourway in exact Shopify Website 1..15 index order, optionally weaving in
  // pinned Shopify website slots (#02 Model Specs, #15 Infographic) in their real positions.
  const buildOrderedCells = (
    cwItems: GridApprovalItem[],
    gate: ListingGateSummary | undefined,
  ): RenderSlotCell[] => {
    const incomingCells: RenderSlotCell[] = cwItems.map(item => ({
      kind: 'incoming',
      item,
      flatIndex: visibleIndexByKey.get(item.key) ?? 0,
    }))
    const includePinned = showPinnedPattern && (statusFilter === 'all' || statusFilter === 'in_review')
    if (!includePinned) return incomingCells

    const presentPos = new Set(cwItems.map(i => i.position))
    const pinnedLookup = new Map((gate?.pinnedSlots ?? []).map(p => [p.position, p]))
    const pinnedCells: RenderSlotCell[] = SHOPIFY_PDP_SLOTS.filter(s => s.pinned && !presentPos.has(s.position)).map(
      s => ({
        kind: 'pinned',
        position: s.position,
        slotCode: s.slotCode,
        title: s.title,
        segmentLabel: s.segmentLabel,
        src: pinnedLookup.get(s.position)?.src,
      }),
    )

    return [...incomingCells, ...pinnedCells].sort((a, b) => {
      const posA = a.kind === 'incoming' ? a.item.position : a.position
      const posB = b.kind === 'incoming' ? b.item.position : b.position
      return posA - posB
    })
  }

  const gridNode = (
    <section
      className="cva cva-grid-shell"
      data-fullscreen={fullScreenGrid ? 'true' : 'false'}
      data-testid="cva-landing-grid"
      aria-label="Pending approval images grid segmented by SKU"
    >
      {/* Top Grid Control Bar: Exact Status Counters + Multi-Select + Full-Screen */}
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
              <span
                className={`font-mono text-[11px] tabular-nums ${statusFilter === tab.id ? 'opacity-85' : 'text-[var(--cva-label-3)]'}`}
                data-testid={`cva-grid-count-${tab.id}`}
              >
                {statusCounts[tab.id]}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          <button
            type="button"
            aria-pressed={showPinnedPattern}
            onClick={() => setShowPinnedPattern(v => !v)}
            title="Show pinned Shopify website slots #02 (Model Specs) and #15 (Infographic) in exact website order"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition ${
              showPinnedPattern
                ? 'border-[var(--cva-accent)] bg-[var(--cva-accent-soft)] text-[var(--cva-label)]'
                : 'border-[var(--cva-hairline)] bg-[var(--cva-surface)] text-[var(--cva-label-2)] hover:border-[var(--cva-accent)]'
            }`}
            data-testid="cva-grid-pinned-toggle"
          >
            <Pin size={12} />
            <span>Shopify #01–#15</span>
          </button>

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

      {/* SKU Segmentation Filter Bar + Live Status Summary */}
      {allSkuSections.length > 0 && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--cva-hairline)] bg-[var(--cva-surface)] px-3.5 py-2"
          data-testid="cva-sku-filter-bar"
        >
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter by SKU section">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--cva-label-3)]">
              <Layers size={12} />SKUs
            </span>
            <button
              type="button"
              role="tab"
              aria-selected={selectedSku === 'ALL'}
              onClick={() => {
                setSelectedSku('ALL')
                setSelectedKeys([])
                lastClickedIdxRef.current = null
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition ${
                selectedSku === 'ALL'
                  ? 'bg-[var(--cva-primary-bg)] text-[var(--cva-primary-ink)]'
                  : 'bg-[var(--cva-surface-muted)] text-[var(--cva-label-2)] hover:text-[var(--cva-label)]'
              }`}
              data-testid="cva-sku-tab-ALL"
            >
              <span>All SKUs ({allSkuSections.length})</span>
              <span className="font-mono text-[10.5px] tabular-nums opacity-80">{channelFiltered.length}</span>
            </button>
            {allSkuSections.map(sec => {
              const key = sec.sku.toUpperCase()
              const active = selectedSku === key
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedSku(key)
                    setSelectedKeys([])
                    lastClickedIdxRef.current = null
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition ${
                    active
                      ? 'bg-[var(--cva-primary-bg)] text-[var(--cva-primary-ink)]'
                      : 'bg-[var(--cva-surface-muted)] text-[var(--cva-label-2)] hover:text-[var(--cva-label)]'
                  }`}
                  data-testid={`cva-sku-tab-${key}`}
                >
                  <span className="font-mono">{sec.sku}</span>
                  <span className="font-mono text-[10.5px] tabular-nums opacity-80">
                    {sec.counts.in_review > 0 ? `${sec.counts.in_review} pending` : `${sec.counts.approved}/${sec.counts.all}`}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Exact invariant count readout for active scope */}
          <div
            className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold tabular-nums"
            data-testid="cva-exact-totals"
          >
            <span className="text-[var(--cva-label-2)]">{statusCounts.in_review} pending</span>
            <span className="opacity-30">·</span>
            <span className="text-[var(--cva-green-ink)]">{statusCounts.approved} approved</span>
            <span className="opacity-30">·</span>
            <span className="text-[var(--cva-orange-ink)]">{statusCounts.rework} rework</span>
            <span className="opacity-30">·</span>
            <span className="text-[var(--cva-red-ink)]">{statusCounts.rejected} rejected</span>
            <span className="opacity-30">·</span>
            <span className="text-[var(--cva-label)]">{statusCounts.all} total</span>
          </div>
        </div>
      )}

      {/* Main SKU-Segmented Shopify Website Index Grid */}
      <div className={fullScreenGrid ? 'min-h-0 flex-1 space-y-5 overflow-y-auto pr-1 pb-28' : 'space-y-5'}>
        {renderedSkuSections.length === 0 ? (
          <div className="cva-panel px-6 py-14 text-center">
            <p className="m-0 text-[16px] font-semibold">
              {statusFilter === 'in_review'
                ? 'All images have been reviewed!'
                : `No ${statusFilter === 'all' ? '' : STATUS_LABEL[statusFilter].toLowerCase() + ' '}images match this view`}
            </p>
            <p className="m-0 mt-1.5 text-[13px] text-[var(--cva-label-2)]">
              {statusCounts.all > 0
                ? `${statusCounts.in_review} pending · ${statusCounts.approved} approved · ${statusCounts.rework} rework · ${statusCounts.rejected} rejected across ${statusCounts.all} image(s).`
                : 'E-Com images approved in Content Vault arrive here automatically in SKU sections.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {statusFilter === 'in_review' && statusCounts.approved > 0 && onOpenWebsitePreview && (
                <button
                  type="button"
                  onClick={() => onOpenWebsitePreview()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cva-primary-bg)] px-4 py-2 text-[12px] font-semibold text-[var(--cva-primary-ink)] transition hover:opacity-90"
                  data-testid="cva-grid-all-done-website-preview"
                >
                  <Globe size={13} />
                  <span>Open Website Preview ({statusCounts.approved} approved)</span>
                </button>
              )}
              {statusFilter === 'in_review' &&
                listingGates
                  .filter(g => g.editable && g.counts.all > 0 && g.counts.approved === g.counts.all)
                  .map(g => (
                    <button
                      key={`done-finalize-${g.idempotencyKey}`}
                      type="button"
                      disabled={g.busy}
                      onClick={g.onFinalApprove}
                      className="cva-btn cva-btn-approve h-9 px-4 text-[12px]"
                      data-testid={`cva-grid-all-done-finalize-${g.itemId}`}
                    >
                      {g.busy ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : isLiveShopify ? (
                        <UploadCloud size={13} />
                      ) : (
                        <CheckCircle2 size={13} />
                      )}
                      <span>
                        {isLiveShopify
                          ? `Final Approve & Upload ${g.sku} (${g.colourName}) to Shopify`
                          : `Final Approval · ${g.sku} (${g.colourName})`}
                      </span>
                    </button>
                  ))}
              {statusFilter === 'in_review' &&
                listingGates
                  .filter(g => g.editable && g.counts.rework + g.counts.rejected > 0)
                  .map(g => (
                    <button
                      key={`done-rework-${g.idempotencyKey}`}
                      type="button"
                      disabled={g.busy}
                      onClick={g.onFinalRework}
                      className="cva-btn cva-btn-rework h-9 px-4 text-[12px]"
                      data-testid={`cva-grid-all-done-rework-${g.itemId}`}
                    >
                      <RotateCcw size={13} />
                      <span>
                        Send Rework to Vault · {g.sku} ({g.counts.rework + g.counts.rejected})
                      </span>
                    </button>
                  ))}
              {statusFilter !== 'all' && statusCounts.all > 0 && (
                <button
                  type="button"
                  className="cva-chip !px-4 !py-1.5 !text-[12px]"
                  onClick={() => onStatusFilter('all')}
                >
                  Show all {statusCounts.all} images
                </button>
              )}
            </div>
          </div>
        ) : (
          renderedSkuSections.map(skuSection => {
            const skuEditableVisible = skuSection.visibleColourways.flatMap(cw => cw.visibleItems).filter(i => i.editable)
            const skuAllSelected = skuEditableVisible.length > 0 && skuEditableVisible.every(i => selectedSet.has(i.key))

            return (
              <section
                key={skuSection.sku}
                className="rounded-2xl border border-[var(--cva-hairline)] bg-[var(--cva-surface)] p-3.5 sm:p-4"
                data-testid={`cva-sku-section-${skuSection.sku.toUpperCase()}`}
                aria-label={`SKU ${skuSection.sku} approval section`}
              >
                {/* SKU Section Header */}
                <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--cva-hairline)] pb-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-[var(--cva-primary-bg)] px-2.5 py-0.5 font-mono text-[12px] font-bold tracking-wide text-[var(--cva-primary-ink)]">
                        {skuSection.sku}
                      </span>
                      {skuSection.vaultSku && skuSection.vaultSku !== skuSection.sku && (
                        <span className="font-mono text-[11px] text-[var(--cva-label-3)]">
                          Shopify {skuSection.vaultSku}
                        </span>
                      )}
                      <h3 className="m-0 truncate text-[15px] font-semibold text-[var(--cva-label)]">
                        {skuSection.productTitle}
                      </h3>
                      <span className="rounded-full bg-[var(--cva-surface-muted)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--cva-label-2)]">
                        Website Upload Order #01–#15
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      className="flex flex-wrap items-center gap-1.5 rounded-full bg-[var(--cva-surface-muted)] px-3 py-1 font-mono text-[11px] font-semibold tabular-nums"
                      data-testid={`cva-sku-counts-${skuSection.sku.toUpperCase()}`}
                    >
                      <span className="text-[var(--cva-label-2)]">{skuSection.counts.in_review} pending</span>
                      <span className="opacity-30">·</span>
                      <span className="text-[var(--cva-green-ink)]">{skuSection.counts.approved} approved</span>
                      <span className="opacity-30">·</span>
                      <span className="text-[var(--cva-orange-ink)]">{skuSection.counts.rework} rework</span>
                      <span className="opacity-30">·</span>
                      <span className="text-[var(--cva-red-ink)]">{skuSection.counts.rejected} rejected</span>
                      <span className="opacity-30">·</span>
                      <span className="text-[var(--cva-label)]">{skuSection.counts.all} total</span>
                    </div>

                    {skuEditableVisible.length > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleSelectGroup(skuEditableVisible)}
                        className="rounded-full border border-[var(--cva-hairline)] bg-[var(--cva-surface)] px-3 py-1 text-[11px] font-semibold text-[var(--cva-label)] transition hover:border-[var(--cva-accent)]"
                        data-testid={`cva-sku-select-${skuSection.sku.toUpperCase()}`}
                      >
                        {skuAllSelected ? `Deselect ${skuSection.sku}` : `Select ${skuSection.sku} (${skuEditableVisible.length})`}
                      </button>
                    )}
                  </div>
                </header>

                {/* Colourways inside this SKU section, each in exact Shopify Website Index #01–#15 */}
                <div className="mt-3.5 space-y-4">
                  {skuSection.visibleColourways.map(cw => {
                    const gate = gateByKey.get(cw.idempotencyKey)
                    const allApproved = cw.counts.all > 0 && cw.counts.approved === cw.counts.all
                    const sendBack = cw.counts.rework + cw.counts.rejected
                    const canFinalize = Boolean(gate && gate.editable && !gate.busy && allApproved)
                    const cells = buildOrderedCells(cw.visibleItems, gate)

                    return (
                      <div key={cw.idempotencyKey} className="space-y-2.5">
                        {/* Colourway Sub-Header + Direct Finalize / Rework Actions */}
                        <div
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--cva-surface-muted)] px-3 py-2 text-[12px]"
                          data-testid={`cva-grid-gate-${gate?.itemId ?? cw.idempotencyKey}`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--cva-label)]">
                              <span
                                className="h-3 w-3 rounded-full border border-black/20 dark:border-white/25"
                                style={{ backgroundColor: cw.colourHex }}
                              />
                              <span>{cw.colourName}</span>
                            </span>
                            <span className="font-mono text-[11px] tabular-nums text-[var(--cva-label-2)]">
                              <span className="text-[var(--cva-green-ink)]">{cw.counts.approved}/{cw.counts.all}</span> approved
                              {' · '}
                              <span>{cw.counts.in_review} pending</span>
                              {cw.counts.rework > 0 && <> · <span className="text-[var(--cva-orange-ink)]">{cw.counts.rework} rework</span></>}
                              {cw.counts.rejected > 0 && <> · <span className="text-[var(--cva-red-ink)]">{cw.counts.rejected} rejected</span></>}
                            </span>
                          </div>

                          {gate && (
                            <div className="flex flex-wrap items-center gap-2">
                              {gate.onOpenWebsitePreview && cw.counts.approved > 0 && (
                                <button
                                  type="button"
                                  onClick={gate.onOpenWebsitePreview}
                                  className={`inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition ${
                                    allApproved
                                      ? 'border-emerald-500/60 bg-emerald-500/12 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200'
                                      : 'border-[var(--cva-hairline)] bg-[var(--cva-surface)] text-[var(--cva-label)] hover:border-[var(--cva-accent)]'
                                  }`}
                                  title="Preview how approved images look on the saadaa.in product page"
                                  data-testid={`cva-grid-website-preview-${gate.itemId}`}
                                >
                                  <Globe size={12} />
                                  <span>Website Preview</span>
                                </button>
                              )}
                              {gate.editable && sendBack > 0 && (
                                <button
                                  type="button"
                                  disabled={gate.busy}
                                  onClick={gate.onFinalRework}
                                  className="cva-btn cva-btn-rework h-[30px] px-3 text-[11px]"
                                  title="Send flagged/rejected images back to Content Vault via backend pipeline"
                                  data-testid={`cva-grid-rework-send-${gate.itemId}`}
                                >
                                  <RotateCcw size={12} />Send Rework to Vault ({sendBack})
                                </button>
                              )}
                              {canFinalize && (
                                <button
                                  type="button"
                                  disabled={gate.busy}
                                  onClick={gate.onFinalApprove}
                                  className="cva-btn cva-btn-approve h-[30px] px-3.5 text-[11px]"
                                  data-testid={`cva-grid-final-approve-${gate.itemId}`}
                                >
                                  {gate.busy ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : isLiveShopify ? (
                                    <UploadCloud size={13} />
                                  ) : (
                                    <CheckCircle2 size={12} />
                                  )}
                                  <span>{isLiveShopify ? 'Final Approve & Upload to Shopify' : 'Final Approval'}</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {gate?.advisoryNotes && gate.advisoryNotes.length > 0 && (
                          <p className="m-0 rounded-lg bg-amber-500/10 px-3 py-1.5 text-[11.5px] text-[var(--cva-orange-ink)]">
                            Advisory: {gate.advisoryNotes.join(' · ')} (you can still finalize & upload directly once all slots are approved).
                          </p>
                        )}

                        {/* Ordered Shopify Website PDP Grid (#01 → #15) */}
                        <div
                          className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7"
                          data-testid="cva-grid-cards"
                        >
                          {cells.map(cell => {
                            if (cell.kind === 'pinned') {
                              return (
                                <article
                                  key={`pinned-${cw.idempotencyKey}-${cell.position}`}
                                  className="flex flex-col overflow-hidden rounded-[16px] border border-dashed border-[var(--cva-hairline)] bg-[var(--cva-surface-muted)]/60 opacity-80"
                                  data-pinned="true"
                                  data-shopify-index={cell.position}
                                  data-testid={`cva-grid-pinned-${cw.idempotencyKey}-${cell.position}`}
                                >
                                  <div className="relative aspect-[3/4] w-full overflow-hidden bg-[var(--cva-surface-muted)]">
                                    {cell.src ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img src={cell.src} alt={cell.title} loading="lazy" className="h-full w-full object-cover opacity-75" />
                                    ) : (
                                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-3 text-center">
                                        <Pin size={18} className="text-[var(--cva-label-3)]" />
                                        <span className="font-mono text-[11px] font-bold text-[var(--cva-label-2)]">
                                          Shopify #{pad(cell.position)}
                                        </span>
                                        <span className="text-[11px] font-medium text-[var(--cva-label-3)]">
                                          {cell.slotCode === 'ModelSpecs' ? 'Model Specs Card' : 'GSM & Care Infographic'}
                                        </span>
                                        <span className="rounded-full bg-[var(--cva-surface)] px-2 py-0.5 text-[9.5px] font-semibold text-[var(--cva-label-3)]">
                                          Kept on Shopify
                                        </span>
                                      </div>
                                    )}
                                    <span className="absolute left-2 top-2 rounded-full bg-black/72 px-2 py-0.5 font-mono text-[10px] font-bold text-white backdrop-blur-sm">
                                      #{pad(cell.position)}
                                    </span>
                                    <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/68 px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-white backdrop-blur-sm">
                                      <Pin size={9} />Pinned
                                    </span>
                                  </div>
                                  <div className="flex flex-col gap-0.5 px-2.5 py-2">
                                    <span className="truncate text-[11.5px] font-semibold text-[var(--cva-label-2)]">
                                      {cell.title}
                                    </span>
                                    <span className="text-[10.5px] text-[var(--cva-label-3)]">
                                      {cell.segmentLabel} · preserved on website
                                    </span>
                                  </div>
                                </article>
                              )
                            }

                            const { item, flatIndex } = cell
                            const checked = selectedSet.has(item.key)
                            const burst = cardBursts[item.key]
                            const tone: BorderActionTone | 'in_review' = burst ? burst.tone : item.review.status
                            const deltaPass = typeof item.deltaE00 === 'number' && item.deltaE00 <= DELTA_PASS
                            const slotMeta = getShopifySlotMeta(item.position, item.slotCode)

                            return (
                              <article
                                key={item.key}
                                className="cva-grid-card group"
                                data-checked={checked ? 'true' : 'false'}
                                data-shopify-index={item.position}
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
                                          toggleSelectItem(item, flatIndex, e.shiftKey)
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
                                            toggleSelectItem(item, flatIndex, e.shiftKey)
                                          }}
                                          data-testid={`cva-grid-check-${item.itemId}-${item.position}`}
                                        >
                                          <Check size={14} strokeWidth={2.7} className={checked ? 'opacity-100' : 'opacity-45'} />
                                        </button>
                                      )}

                                      {/* Top-right Shopify Website Index + Segment + Status */}
                                      <div className="pointer-events-none absolute right-2 top-2 flex flex-col items-end gap-1">
                                        <span className="rounded-full bg-black/78 px-2 py-0.5 font-mono text-[10px] font-bold tracking-wide text-white backdrop-blur-sm">
                                          #{pad(item.position)} · {slotMeta.segmentLabel}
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

                                    {/* Compact Card Footer with Exact Shopify Index & Slot Name */}
                                    <div className="flex flex-1 flex-col justify-between gap-1 px-2.5 py-2">
                                      <div className="flex items-center justify-between gap-1.5">
                                        <span className="truncate text-[12px] font-semibold text-[var(--cva-label)]" title={`${slotMeta.title} (${item.slotCode})`}>
                                          <span className="font-mono text-[11px] text-[var(--cva-label-3)]">#{pad(item.position)}</span> {slotMeta.shortTitle}
                                        </span>
                                        {typeof item.deltaE00 === 'number' && (
                                          <span className={`shrink-0 font-mono text-[10px] font-semibold tabular-nums ${deltaPass ? 'text-[var(--cva-green-ink)]' : 'text-[var(--cva-orange-ink)]'}`}>
                                            ΔE {item.deltaE00.toFixed(1)}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center justify-between gap-1 text-[10.5px] text-[var(--cva-label-2)]">
                                        <span className="truncate font-mono">{item.slotCode}</span>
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
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })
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
