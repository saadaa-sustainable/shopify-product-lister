'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Grid3X3,
  Layers,
  Loader2,
  Maximize2,
  Monitor,
  Pin,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Truck,
  UploadCloud,
  X,
} from 'lucide-react'
import {
  buildWebsitePreviewSlots,
  type WebsitePreviewCell,
  type WebsitePreviewPinnedInput,
  type WebsitePreviewSlotInput,
} from './pdp-index'
import { STATUS_LABEL, type SlotFilter } from './status'
import './vault-approvals.css'

const pad = (n: number) => String(n).padStart(2, '0')
const SIZES = ['S', 'M', 'L', 'XL', '2XL'] as const

export type WebsitePreviewLayout = 'desktop' | 'mobile' | 'index_grid'

export interface WebsitePreviewListing {
  idempotencyKey: string
  itemId: string
  sku: string
  vaultSku?: string
  productTitle: string
  handle?: string
  collection?: string
  fabric?: string
  gsm?: string
  descriptionNote?: string
  colourName: string
  colourHex: string
  serverStatus: 'pending_review' | 'approved' | 'rejected' | 'superseded'
  isPractice?: boolean
  practiceFinalApproved?: boolean
  adminUrl?: string
  slots: WebsitePreviewSlotInput[]
  pinnedSlots: WebsitePreviewPinnedInput[]
  counts: Record<SlotFilter, number>
  editable: boolean
  busy: boolean
  onFinalApprove?: () => void
  onResetPractice?: () => void
}

export interface WebsitePreviewPanelProps {
  listings: WebsitePreviewListing[]
  focusedKey?: string | null
  onFocusChange?: (idempotencyKey: string) => void
  onBackToApprovalGrid?: () => void
  targetKind?: string
}

interface SkuPreviewGroup {
  sku: string
  vaultSku: string
  productTitle: string
  listings: WebsitePreviewListing[]
  approvedImages: number
  totalImages: number
  allReadyOrLive: boolean
  anyUploaded: boolean
}

function StorefrontImg({
  src,
  alt,
  className = 'h-full w-full object-cover',
}: {
  src?: string
  alt: string
  className?: string
}) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#f4f1ec] p-3 text-center font-mono text-[11px] text-[#7c7468]">
        {alt}
      </div>
    )
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" onError={() => setBroken(true)} className={className} />
}

function PinnedStorefrontCard({
  cell,
  fabric,
  gsm,
  showIndexBadge,
}: {
  cell: WebsitePreviewCell
  fabric?: string
  gsm?: string
  showIndexBadge: boolean
}) {
  const isModelSpecs = cell.position === 2 || cell.slotCode === 'ModelSpecs'
  return (
    <div
      className="relative aspect-[3/4] w-full overflow-hidden bg-[#f6f3ee]"
      data-website-slot={cell.position}
      data-slot-kind="pinned"
      data-testid={`cva-web-slot-${cell.position}`}
    >
      {cell.src ? (
        <StorefrontImg src={cell.src} alt={cell.altText} />
      ) : (
        <div className="flex h-full w-full flex-col justify-between border border-[#e7e1d6] bg-[#faf8f4] p-4 sm:p-5 text-[#1a1816]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7c7163]">SAADAA</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#ede7dc] px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-[#5a5146]">
              <Pin size={9} />Shopify #{pad(cell.position)}
            </span>
          </div>

          <div className="my-auto flex flex-col items-center gap-2 text-center">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#dfd7c9] bg-white text-[#5a5146]">
              {isModelSpecs ? <Sparkles size={16} /> : <ShieldCheck size={16} />}
            </span>
            <p className="m-0 text-[13px] font-semibold tracking-tight text-[#1a1816]">
              {isModelSpecs ? 'Model Specs & Fit Card' : 'Fabric, GSM & Care Infographic'}
            </p>
            <p className="m-0 max-w-[200px] text-[11px] leading-relaxed text-[#6b6256]">
              {isModelSpecs
                ? 'Preserved automatically from live Shopify at gallery slot #02.'
                : [fabric, gsm].filter(Boolean).join(' · ') || 'Preserved automatically from live Shopify at gallery slot #15.'}
            </p>
          </div>

          <div className="border-t border-[#e7e1d6] pt-2 text-center font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#8a7f70]">
            Kept in place on upload
          </div>
        </div>
      )}

      {showIndexBadge && (
        <span className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 bg-black/72 px-2 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-sm">
          <Pin size={9} />#{pad(cell.position)} · {cell.shortTitle}
        </span>
      )}
    </div>
  )
}

function PendingSlotPlaceholder({
  cell,
  onGoApprove,
}: {
  cell: WebsitePreviewCell
  onGoApprove?: () => void
}) {
  const statusLabel = cell.pendingStatus ? STATUS_LABEL[cell.pendingStatus] : 'Pending'
  return (
    <div
      className="relative flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 border border-dashed border-[#d7cfc2] bg-[#faf7f2] p-4 text-center text-[#6e6559]"
      data-website-slot={cell.position}
      data-slot-kind="pending"
      data-testid={`cva-web-gap-${cell.position}`}
    >
      <span className="rounded-full bg-[#efe9de] px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-[#3f3931]">
        #{pad(cell.position)} · {cell.segmentLabel}
      </span>
      <p className="m-0 text-[12px] font-semibold text-[#2d2822]">{cell.shortTitle}</p>
      <p className="m-0 text-[11px] text-[#7a7063]">
        {statusLabel} — approve to show on website
      </p>
      {onGoApprove && (
        <button
          type="button"
          onClick={onGoApprove}
          className="mt-1 rounded-full border border-[#cfc5b4] bg-white px-3 py-1 text-[11px] font-semibold text-[#1c1917] transition hover:border-[#1c1917]"
        >
          Review in Grid
        </button>
      )}
    </div>
  )
}

export function WebsitePreviewPanel({
  listings,
  focusedKey,
  onFocusChange,
  onBackToApprovalGrid,
  targetKind,
}: WebsitePreviewPanelProps) {
  const [layout, setLayout] = useState<WebsitePreviewLayout>('desktop')
  const [showIndexBadges, setShowIndexBadges] = useState(true)
  const [showPinned, setShowPinned] = useState(true)
  const [showPendingGaps, setShowPendingGaps] = useState(false)
  const [selectedSize, setSelectedSize] = useState<(typeof SIZES)[number]>('M')
  const [mobileIdx, setMobileIdx] = useState(0)
  const [zoomCellIndex, setZoomCellIndex] = useState<number | null>(null)
  const mobileTrackRef = useRef<HTMLDivElement>(null)

  const isLiveShopify = targetKind === 'shopify-live'

  // Group listings by SKU (same SKU segmentation as the Approval Grid).
  const skuGroups = useMemo<SkuPreviewGroup[]>(() => {
    const order: string[] = []
    const bySku = new Map<string, WebsitePreviewListing[]>()
    for (const listing of listings) {
      const key = listing.sku.toUpperCase()
      if (!bySku.has(key)) {
        bySku.set(key, [])
        order.push(key)
      }
      bySku.get(key)!.push(listing)
    }
    return order.map(skuKey => {
      const group = bySku.get(skuKey)!
      const approvedImages = group.reduce((acc, l) => acc + l.counts.approved, 0)
      const totalImages = group.reduce((acc, l) => acc + l.counts.all, 0)
      const anyUploaded = group.some(l => l.serverStatus === 'approved' || l.practiceFinalApproved)
      const allReadyOrLive = totalImages > 0 && approvedImages === totalImages
      return {
        sku: group[0].sku,
        vaultSku: group[0].vaultSku || group[0].sku,
        productTitle: group[0].productTitle,
        listings: group,
        approvedImages,
        totalImages,
        allReadyOrLive,
        anyUploaded,
      }
    })
  }, [listings])

  // Prefer focused listing, otherwise the first listing that has approved images, else first listing.
  const activeListing = useMemo<WebsitePreviewListing | null>(() => {
    if (listings.length === 0) return null
    if (focusedKey) {
      const exact = listings.find(l => l.idempotencyKey === focusedKey)
      if (exact) return exact
    }
    const withApproved = listings.find(l => l.counts.approved > 0 || l.serverStatus === 'approved' || l.practiceFinalApproved)
    return withApproved ?? listings[0]
  }, [listings, focusedKey])

  const activeSkuGroup = useMemo(() => {
    if (!activeListing) return null
    return skuGroups.find(g => g.sku.toUpperCase() === activeListing.sku.toUpperCase()) ?? null
  }, [skuGroups, activeListing])

  // Reset mobile carousel position when switching listings/colourways.
  useEffect(() => {
    setMobileIdx(0)
    setZoomCellIndex(null)
    if (mobileTrackRef.current) mobileTrackRef.current.scrollTo({ left: 0 })
  }, [activeListing?.idempotencyKey])

  const cells = useMemo<WebsitePreviewCell[]>(() => {
    if (!activeListing) return []
    const treatAllApproved = activeListing.serverStatus === 'approved' || Boolean(activeListing.practiceFinalApproved)
    const normalizedSlots: WebsitePreviewSlotInput[] = treatAllApproved
      ? activeListing.slots.map(s => ({ ...s, status: 'approved' }))
      : activeListing.slots
    return buildWebsitePreviewSlots({
      slots: normalizedSlots,
      pinnedSlots: activeListing.pinnedSlots,
      includePinned: showPinned,
      includeUnapprovedGaps: showPendingGaps,
    })
  }, [activeListing, showPinned, showPendingGaps])

  // Clickable zoomable cells (approved images + pinned slots that have a live image).
  const zoomableCells = useMemo(
    () => cells.filter(c => (c.kind === 'approved' || c.kind === 'pinned') && Boolean(c.src)),
    [cells],
  )

  const openZoomForCell = useCallback(
    (cell: WebsitePreviewCell) => {
      const idx = zoomableCells.findIndex(z => z.position === cell.position)
      if (idx >= 0) setZoomCellIndex(idx)
    },
    [zoomableCells],
  )

  // PhotoSwipe-style keyboard navigation when zoom lightbox is open.
  useEffect(() => {
    if (zoomCellIndex === null) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setZoomCellIndex(null)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        setZoomCellIndex(i => (i === null ? null : (i + 1) % zoomableCells.length))
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setZoomCellIndex(i => (i === null ? null : (i - 1 + zoomableCells.length) % zoomableCells.length))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [zoomCellIndex, zoomableCells.length])

  const scrollMobileTo = useCallback(
    (nextIdx: number) => {
      if (!mobileTrackRef.current || cells.length === 0) return
      const clamped = Math.max(0, Math.min(cells.length - 1, nextIdx))
      setMobileIdx(clamped)
      const slide = mobileTrackRef.current.children[clamped] as HTMLElement | undefined
      if (slide) {
        mobileTrackRef.current.scrollTo({ left: slide.offsetLeft, behavior: 'smooth' })
      }
    },
    [cells.length],
  )

  const handleMobileScroll = useCallback(() => {
    const el = mobileTrackRef.current
    if (!el || cells.length === 0) return
    const slideWidth = (el.firstElementChild as HTMLElement | null)?.offsetWidth || el.clientWidth * 0.9
    if (slideWidth <= 0) return
    const idx = Math.round(el.scrollLeft / slideWidth)
    setMobileIdx(Math.max(0, Math.min(cells.length - 1, idx)))
  }, [cells.length])

  if (!activeListing) {
    return (
      <section
        className="cva rounded-2xl border border-[var(--cva-hairline)] bg-[var(--cva-surface)] px-6 py-14 text-center"
        data-testid="cva-website-preview-empty"
      >
        <Globe size={28} className="mx-auto text-[var(--cva-label-3)]" />
        <h3 className="m-0 mt-3 text-[16px] font-semibold text-[var(--cva-label)]">
          No approved listings ready for Website Preview yet
        </h3>
        <p className="m-0 mt-1.5 text-[13px] text-[var(--cva-label-2)]">
          Approve E-Com images in the Approval Grid to preview the exact saadaa.in product page layout before and after uploading to Shopify.
        </p>
        {onBackToApprovalGrid && (
          <button
            type="button"
            onClick={onBackToApprovalGrid}
            className="cva-chip mt-4 !px-4 !py-1.5 !text-[12px]"
          >
            <ArrowLeft size={13} className="mr-1 inline" />Go to Approval Grid
          </button>
        )}
      </section>
    )
  }

  const isUploaded = activeListing.serverStatus === 'approved'
  const isPracticeApproved = Boolean(activeListing.isPractice && activeListing.practiceFinalApproved)
  const effectiveApprovedCount = isUploaded || isPracticeApproved ? activeListing.counts.all : activeListing.counts.approved
  const effectivePendingCount = isUploaded || isPracticeApproved ? 0 : activeListing.counts.all - activeListing.counts.approved
  const allApprovedReady = activeListing.counts.all > 0 && effectiveApprovedCount === activeListing.counts.all
  const canDirectUpload = Boolean(
    activeListing.editable &&
      !isUploaded &&
      !isPracticeApproved &&
      allApprovedReady &&
      activeListing.onFinalApprove,
  )
  const hasApprovedImages = effectiveApprovedCount > 0
  const zoomedCell = zoomCellIndex !== null ? zoomableCells[zoomCellIndex] ?? null : null

  return (
    <section
      className="cva flex flex-col gap-4"
      aria-label="Website PDP Preview after approval"
      data-testid="cva-website-preview-panel"
    >
      {/* Top SKU Segmentation & Storefront Controls Bar */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--cva-hairline)] bg-[var(--cva-surface)] p-3.5">
        {/* Row 1: SKU Segmentation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Website preview SKU sections" data-testid="cva-web-sku-bar">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--cva-label-3)]">
              <Layers size={12} />SKUs on Website
            </span>
            {skuGroups.map(group => {
              const skuKey = group.sku.toUpperCase()
              const active = activeListing.sku.toUpperCase() === skuKey
              return (
                <button
                  key={skuKey}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onFocusChange?.(group.listings[0].idempotencyKey)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition ${
                    active
                      ? 'bg-[var(--cva-primary-bg)] text-[var(--cva-primary-ink)]'
                      : 'bg-[var(--cva-surface-muted)] text-[var(--cva-label-2)] hover:text-[var(--cva-label)]'
                  }`}
                  data-testid={`cva-web-sku-tab-${skuKey}`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      group.anyUploaded
                        ? 'bg-[#22c55e]'
                        : group.allReadyOrLive
                          ? 'bg-[#22c55e]'
                          : group.approvedImages > 0
                            ? 'bg-[#f59e0b]'
                            : 'bg-[var(--cva-label-3)]'
                    }`}
                  />
                  <span className="font-mono">{group.sku}</span>
                  <span className="font-mono text-[10.5px] tabular-nums opacity-80">
                    {group.anyUploaded ? 'Live' : `${group.approvedImages}/${group.totalImages}`}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Right Status + Direct Shopify Upload CTA */}
          <div className="flex flex-wrap items-center gap-2">
            {isUploaded ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300"
                data-testid="cva-web-status-uploaded"
              >
                <CheckCircle2 size={13} />Uploaded to Shopify · Live
              </span>
            ) : isPracticeApproved ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300"
                data-testid="cva-web-status-practice-approved"
              >
                <CheckCircle2 size={13} />Final Approved · Website Reflection (Practice)
              </span>
            ) : allApprovedReady ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300"
                data-testid="cva-web-status-ready"
              >
                <CheckCircle2 size={13} />{effectiveApprovedCount}/{activeListing.counts.all} approved · Ready for Website
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-200"
                data-testid="cva-web-status-partial"
              >
                {effectiveApprovedCount}/{activeListing.counts.all} approved · {effectivePendingCount} remaining
              </span>
            )}

            {canDirectUpload && (
              <button
                type="button"
                disabled={activeListing.busy}
                onClick={activeListing.onFinalApprove}
                className="cva-btn cva-btn-approve h-[32px] px-3.5 text-[11.5px]"
                data-testid={`cva-web-upload-shopify-${activeListing.itemId}`}
              >
                {activeListing.busy ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : isLiveShopify ? (
                  <UploadCloud size={13} />
                ) : (
                  <CheckCircle2 size={13} />
                )}
                <span>{isLiveShopify ? 'Final Approve & Upload to Shopify' : 'Final Approval'}</span>
              </button>
            )}

            {isPracticeApproved && activeListing.onResetPractice && (
              <button
                type="button"
                onClick={activeListing.onResetPractice}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cva-hairline)] bg-[var(--cva-surface)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--cva-label)] transition hover:border-[var(--cva-accent)]"
                data-testid="cva-web-reset-practice"
              >
                <RotateCcw size={12} />Reset practice listing
              </button>
            )}

            {activeListing.adminUrl && (
              <a
                href={activeListing.adminUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-[var(--cva-hairline)] bg-[var(--cva-surface)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--cva-label)] transition hover:border-[var(--cva-accent)]"
              >
                <ExternalLink size={12} />Shopify
              </a>
            )}
          </div>
        </div>

        {/* Row 2: Website Grid Layout Switcher & Display Toggles */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cva-hairline)] pt-2.5">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--cva-hairline)] bg-[var(--cva-surface-muted)] p-0.5" role="tablist" aria-label="Website preview layout">
            {(
              [
                ['desktop', 'Desktop · 2-Col Website', Monitor],
                ['mobile', 'Mobile · Swipe', Smartphone],
                ['index_grid', 'Website Index Grid (#01–#15)', Grid3X3],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={layout === id}
                onClick={() => setLayout(id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition ${
                  layout === id
                    ? 'bg-[var(--cva-primary-bg)] text-[var(--cva-primary-ink)]'
                    : 'text-[var(--cva-label-2)] hover:text-[var(--cva-label)]'
                }`}
                data-testid={`cva-web-layout-${id}`}
              >
                <Icon size={12} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={showIndexBadges}
              onClick={() => setShowIndexBadges(v => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                showIndexBadges
                  ? 'border-[var(--cva-accent)] bg-[var(--cva-accent-soft)] text-[var(--cva-label)]'
                  : 'border-[var(--cva-hairline)] bg-[var(--cva-surface)] text-[var(--cva-label-2)]'
              }`}
              data-testid="cva-web-toggle-badges"
            >
              {showIndexBadges ? <Eye size={12} /> : <EyeOff size={12} />}
              <span>Index badges</span>
            </button>

            <button
              type="button"
              aria-pressed={showPinned}
              onClick={() => setShowPinned(v => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                showPinned
                  ? 'border-[var(--cva-accent)] bg-[var(--cva-accent-soft)] text-[var(--cva-label)]'
                  : 'border-[var(--cva-hairline)] bg-[var(--cva-surface)] text-[var(--cva-label-2)]'
              }`}
              data-testid="cva-web-toggle-pinned"
            >
              <Pin size={11} />
              <span>Pinned #02 & #15</span>
            </button>

            {effectivePendingCount > 0 && (
              <button
                type="button"
                aria-pressed={showPendingGaps}
                onClick={() => setShowPendingGaps(v => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  showPendingGaps
                    ? 'border-[var(--cva-accent)] bg-[var(--cva-accent-soft)] text-[var(--cva-label)]'
                    : 'border-[var(--cva-hairline)] bg-[var(--cva-surface)] text-[var(--cva-label-2)]'
                }`}
                data-testid="cva-web-toggle-gaps"
              >
                <span>Pending slots ({effectivePendingCount})</span>
              </button>
            )}

            {onBackToApprovalGrid && (
              <button
                type="button"
                onClick={onBackToApprovalGrid}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--cva-hairline)] bg-[var(--cva-surface)] px-3 py-1 text-[11px] font-semibold text-[var(--cva-label)] transition hover:border-[var(--cva-accent)]"
                data-testid="cva-web-back-grid"
              >
                <ArrowLeft size={12} />Approval Grid
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Empty Approved Guard for Currently Selected SKU */}
      {!hasApprovedImages && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/90 px-4 py-3 text-[12.5px] text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-100"
          data-testid="cva-web-no-approved-banner"
        >
          <div>
            <b>0 images approved for {activeListing.sku} ({activeListing.colourName}) yet.</b> Approve images in the Approval Grid to populate this live website reflection.
          </div>
          <div className="flex items-center gap-2">
            {!showPendingGaps && (
              <button
                type="button"
                onClick={() => setShowPendingGaps(true)}
                className="rounded-full border border-amber-400/70 bg-white/80 px-3 py-1 text-[11.5px] font-semibold text-amber-950 transition hover:bg-white dark:bg-black/30 dark:text-amber-100"
              >
                Show slot positions
              </button>
            )}
            {onBackToApprovalGrid && (
              <button
                type="button"
                onClick={onBackToApprovalGrid}
                className="rounded-full bg-[#111111] px-3 py-1 text-[11.5px] font-semibold text-white transition hover:opacity-90"
              >
                Approve images →
              </button>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE 1: DESKTOP SAADAA.IN STOREFRONT PDP (2-COLUMN 3:4 PORTRAIT GRID)
          ===================================================================== */}
      {layout === 'desktop' && (
        <div
          className="cva-web-storefront overflow-hidden rounded-[20px] border border-[var(--cva-hairline)] bg-white text-[#111111] shadow-sm"
          data-testid="cva-web-desktop-pdp"
        >
          {/* Authentic saadaa.in Announcement Bar */}
          <div className="flex items-center justify-center gap-2 border-b border-[#ece5da] bg-[#f6f1eb] px-4 py-1.5 text-[11px] font-medium tracking-wide text-[#3b352e]">
            <Truck size={12} />
            <span>Free Delivery on Every Order</span>
            <span className="opacity-35">·</span>
            <span className="font-mono text-[10.5px] text-[#6d6356]">saadaa.in Live PDP Reflection</span>
          </div>

          {/* Authentic Minimalist saadaa.in Top Header */}
          <div className="flex items-center justify-between border-b border-[#efefef] px-5 py-3 sm:px-8">
            <div className="flex items-center gap-2 text-[11.5px] text-[#6c665f]">
              <span>Home</span>
              <span>/</span>
              <span>Shop All</span>
              <span>/</span>
              <span className="font-medium text-[#111111]">{activeListing.collection || 'E-Com Collection'}</span>
            </div>
            <span className="text-[16px] font-bold tracking-[0.26em] text-[#111111]">SAADAA</span>
            <div className="flex items-center gap-2 text-[11.5px] text-[#6c665f]">
              <span className="font-mono text-[10.5px] text-[#4b453e]">
                {cells.filter(c => c.kind === 'approved').length} approved
                {showPinned ? ` + ${cells.filter(c => c.kind === 'pinned').length} pinned` : ''}
              </span>
              <ShoppingBag size={16} className="text-[#111111]" />
            </div>
          </div>

          {/* Main 2-Column Storefront Body (~58% 2-Col Image Grid / ~42% Sticky Product Info) */}
          <div className="mx-auto grid max-w-[1340px] grid-cols-1 gap-7 px-4 py-6 sm:px-8 lg:grid-cols-[minmax(0,1.42fr)_minmax(340px,1fr)] lg:gap-10">
            {/* LEFT: Exact saadaa.in Uniform 2-Column 3:4 Portrait Editorial Grid */}
            <div className="min-w-0">
              {cells.length === 0 ? (
                <div className="flex aspect-[4/3] w-full flex-col items-center justify-center border border-dashed border-[#ded7cb] bg-[#faf8f4] p-8 text-center">
                  <p className="m-0 text-[14px] font-semibold text-[#23201c]">No approved slots visible yet</p>
                  <p className="m-0 mt-1 text-[12px] text-[#736a5e]">
                    Approve images in the Approval Grid or toggle &ldquo;Pending slots&rdquo; to preview the 2-column PDP grid skeleton.
                  </p>
                </div>
              ) : (
                <div
                  className="cva-web-pdp-grid grid grid-cols-2 gap-[2px] bg-[#f3f0ea]"
                  data-testid="cva-web-desktop-grid"
                >
                  {cells.map(cell => {
                    if (cell.kind === 'pinned') {
                      return (
                        <PinnedStorefrontCard
                          key={`pinned-${cell.position}`}
                          cell={cell}
                          fabric={activeListing.fabric}
                          gsm={activeListing.gsm}
                          showIndexBadge={showIndexBadges}
                        />
                      )
                    }
                    if (cell.kind === 'pending') {
                      return (
                        <PendingSlotPlaceholder
                          key={`pending-${cell.position}`}
                          cell={cell}
                          onGoApprove={onBackToApprovalGrid}
                        />
                      )
                    }
                    return (
                      <button
                        key={`approved-${cell.position}`}
                        type="button"
                        onClick={() => openZoomForCell(cell)}
                        className="group relative aspect-[3/4] w-full cursor-zoom-in overflow-hidden bg-[#f6f5f3] p-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
                        data-website-slot={cell.position}
                        data-slot-kind="approved"
                        data-testid={`cva-web-slot-${cell.position}`}
                        aria-label={`Zoom Shopify slot ${pad(cell.position)} ${cell.shortTitle}`}
                      >
                        <StorefrontImg
                          src={cell.src}
                          alt={cell.altText}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                        {showIndexBadges && (
                          <span className="pointer-events-none absolute left-2 top-2 bg-black/72 px-2 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-sm">
                            #{pad(cell.position)} · {cell.shortTitle}
                          </span>
                        )}
                        <span className="pointer-events-none absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/85 text-[#111111] opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
                          <Maximize2 size={12} />
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* RIGHT: Sticky saadaa.in Product Info Column */}
            <aside className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start" data-testid="cva-web-product-info">
              <div className="space-y-2 border-b border-[#ece7df] pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7a7063]">
                    SKU · {activeListing.sku}
                    {activeListing.vaultSku && activeListing.vaultSku !== activeListing.sku ? ` → Shopify ${activeListing.vaultSku}` : ''}
                  </span>
                  <span className="rounded bg-[#f6f1eb] px-2 py-0.5 text-[11px] font-semibold text-[#3f382f]">
                    {cells.filter(c => c.kind === 'approved').length}/{activeListing.counts.all} E-Com approved
                  </span>
                </div>
                <h2 className="m-0 text-[22px] font-medium leading-snug tracking-tight text-[#111111]">
                  {activeListing.productTitle}
                </h2>
                <p className="m-0 text-[12px] text-[#6d665e]">
                  Exact website PDP 2-column gallery order (`#01` → `#15`) as customers see it on <b>saadaa.in</b>.
                </p>
              </div>

              {/* Colour Swatches (interactive across colourways of the active SKU) */}
              <div className="space-y-2">
                <p className="m-0 text-[12.5px] text-[#3a352f]">
                  Color: <strong className="font-semibold text-[#111111]">{activeListing.colourName}</strong>
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  {(activeSkuGroup?.listings ?? [activeListing]).map(cw => {
                    const selected = cw.idempotencyKey === activeListing.idempotencyKey
                    return (
                      <button
                        key={cw.idempotencyKey}
                        type="button"
                        onClick={() => onFocusChange?.(cw.idempotencyKey)}
                        title={cw.colourName}
                        aria-label={`Select colour ${cw.colourName}`}
                        aria-pressed={selected}
                        className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                          selected ? 'border-[#111111] ring-1 ring-[#111111] ring-offset-2' : 'border-black/15 hover:border-black/45'
                        }`}
                        data-testid={`cva-web-swatch-${cw.itemId}`}
                      >
                        <span
                          className="h-6 w-6 rounded-full border border-black/10"
                          style={{ backgroundColor: cw.colourHex }}
                        />
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* saadaa.in Rectangular Size Selector Mock */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11.5px] font-semibold uppercase tracking-wider text-[#3a352f]">
                  <span>Select Size</span>
                  <span className="font-normal underline decoration-[#b8b0a3] underline-offset-4">Size Chart</span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {SIZES.map(sz => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setSelectedSize(sz)}
                      className={`h-10 border text-[12.5px] font-medium transition ${
                        selectedSize === sz
                          ? 'border-[#111111] bg-[#111111] text-white'
                          : 'border-[#d6d0c6] bg-white text-[#111111] hover:border-[#111111]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              {/* Storefront CTA Preview + Live Upload Shortcut */}
              <div className="space-y-2">
                <div className="flex h-12 w-full items-center justify-center gap-2 bg-[#111111] text-[12.5px] font-semibold uppercase tracking-[0.14em] text-white select-none">
                  <ShoppingBag size={15} />
                  <span>Add to Bag</span>
                </div>
                <p className="m-0 text-center text-[10.5px] text-[#837a6d]">
                  Storefront layout preview — live checkout happens on saadaa.in after Shopify upload.
                </p>
              </div>

              {/* Shipping & Trust Strip */}
              <div className="grid grid-cols-3 gap-2 border-y border-[#ece7df] py-3 text-center text-[11px] text-[#453e37]">
                <div className="flex flex-col items-center gap-1">
                  <Truck size={14} className="text-[#111111]" />
                  <span>Free Delivery</span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <RotateCcw size={14} className="text-[#111111]" />
                  <span>Free Returns</span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <ShieldCheck size={14} className="text-[#111111]" />
                  <span>14-Day Guarantee</span>
                </div>
              </div>

              {/* Key Highlights Flat Spec Block (matching saadaa.in) */}
              <div className="space-y-2">
                <h3 className="m-0 text-[12.5px] font-semibold uppercase tracking-[0.12em] text-[#111111]">
                  Key Highlights
                </h3>
                <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12px]">
                  {activeListing.fabric && (
                    <div>
                      <dt className="text-[10.5px] uppercase tracking-wider text-[#847a6c]">Fabric</dt>
                      <dd className="m-0 mt-0.5 font-medium text-[#111111]">{activeListing.fabric}</dd>
                    </div>
                  )}
                  {activeListing.gsm && (
                    <div>
                      <dt className="text-[10.5px] uppercase tracking-wider text-[#847a6c]">Weight</dt>
                      <dd className="m-0 mt-0.5 font-medium text-[#111111]">{activeListing.gsm}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-[10.5px] uppercase tracking-wider text-[#847a6c]">Colour</dt>
                    <dd className="m-0 mt-0.5 font-medium text-[#111111]">{activeListing.colourName}</dd>
                  </div>
                  <div>
                    <dt className="text-[10.5px] uppercase tracking-wider text-[#847a6c]">PDP Grid</dt>
                    <dd className="m-0 mt-0.5 font-medium text-[#111111]">2-Col 3:4 · {cells.length} slots</dd>
                  </div>
                  {activeListing.handle && (
                    <div className="col-span-2">
                      <dt className="text-[10.5px] uppercase tracking-wider text-[#847a6c]">Shopify Handle</dt>
                      <dd className="m-0 mt-0.5 font-mono text-[11.5px] text-[#3f382f]">/products/{activeListing.handle}</dd>
                    </div>
                  )}
                  {activeListing.descriptionNote && (
                    <div className="col-span-2">
                      <dt className="text-[10.5px] uppercase tracking-wider text-[#847a6c]">Fit & Notes</dt>
                      <dd className="m-0 mt-0.5 leading-relaxed text-[#3a352f]">{activeListing.descriptionNote}</dd>
                    </div>
                  )}
                </dl>
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE 2: MOBILE SAADAA.IN PDP PREVIEW (390PX SWIPE CAROUSEL + EDGE PEEK)
          ===================================================================== */}
      {layout === 'mobile' && (
        <div className="flex justify-center py-2" data-testid="cva-web-mobile-pdp">
          <div className="w-full max-w-[396px] overflow-hidden rounded-[32px] border-[6px] border-[#1c1917] bg-white text-[#111111] shadow-2xl">
            <div className="flex items-center justify-center bg-[#f6f1eb] py-1.5 text-[10.5px] font-medium text-[#3b352e]">
              Free Delivery on Every Order
            </div>
            <div className="flex items-center justify-between border-b border-[#efefef] px-4 py-2.5">
              <span className="font-mono text-[10.5px] text-[#7c7366]">{activeListing.sku}</span>
              <span className="text-[14px] font-bold tracking-[0.24em] text-[#111111]">SAADAA</span>
              <ShoppingBag size={15} />
            </div>

            {/* Horizontal Swipe Carousel with ~30px Next-Slide Peek (exact saadaa.in mobile pattern) */}
            <div className="relative bg-[#f5f2ed]">
              {cells.length === 0 ? (
                <div className="flex aspect-[3/4] items-center justify-center p-6 text-center text-[12px] text-[#7a7063]">
                  No approved images to preview yet.
                </div>
              ) : (
                <>
                  <div
                    ref={mobileTrackRef}
                    onScroll={handleMobileScroll}
                    className="cva-web-mobile-track flex snap-x snap-mandatory gap-[2px] overflow-x-auto"
                    data-testid="cva-web-mobile-carousel"
                  >
                    {cells.map(cell => (
                      <div key={`mob-${cell.kind}-${cell.position}`} className="w-[90%] shrink-0 snap-start">
                        {cell.kind === 'pinned' ? (
                          <PinnedStorefrontCard
                            cell={cell}
                            fabric={activeListing.fabric}
                            gsm={activeListing.gsm}
                            showIndexBadge={showIndexBadges}
                          />
                        ) : cell.kind === 'pending' ? (
                          <PendingSlotPlaceholder cell={cell} onGoApprove={onBackToApprovalGrid} />
                        ) : (
                          <button
                            type="button"
                            onClick={() => openZoomForCell(cell)}
                            className="relative block aspect-[3/4] w-full cursor-zoom-in overflow-hidden bg-[#f6f5f3] p-0"
                            data-website-slot={cell.position}
                            data-slot-kind="approved"
                          >
                            <StorefrontImg src={cell.src} alt={cell.altText} />
                            {showIndexBadges && (
                              <span className="pointer-events-none absolute left-2.5 top-2.5 bg-black/72 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                                #{pad(cell.position)} · {cell.shortTitle}
                              </span>
                            )}
                            <span className="pointer-events-none absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#111111] shadow-sm">
                              <Maximize2 size={13} />
                            </span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {cells.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => scrollMobileTo(mobileIdx - 1)}
                        disabled={mobileIdx === 0}
                        aria-label="Previous slide"
                        className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#111111] shadow-md disabled:opacity-30"
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollMobileTo(mobileIdx + 1)}
                        disabled={mobileIdx >= cells.length - 1}
                        aria-label="Next slide"
                        className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-[#111111] shadow-md disabled:opacity-30"
                      >
                        <ChevronRight size={16} />
                      </button>
                    </>
                  )}

                  {/* Horizontal Progress Track matching saadaa.in mobile carousel */}
                  <div className="bg-white px-4 py-2">
                    <div className="h-[3px] w-full overflow-hidden bg-[#e7e1d7]">
                      <div
                        className="h-full bg-[#111111] transition-all duration-200"
                        style={{ width: `${((mobileIdx + 1) / Math.max(1, cells.length)) * 100}%` }}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#786f62]">
                      <span>
                        Slide {mobileIdx + 1} / {cells.length}
                      </span>
                      <span>
                        {cells[mobileIdx] ? `#${pad(cells[mobileIdx].position)} · ${cells[mobileIdx].shortTitle}` : ''}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Stacked Mobile Product Details */}
            <div className="space-y-3.5 p-4">
              <div>
                <p className="m-0 text-[10.5px] uppercase tracking-[0.14em] text-[#7a7063]">
                  {activeListing.collection || 'SAADAA'} · {activeListing.sku}
                </p>
                <h2 className="m-0 mt-1 text-[17px] font-medium leading-snug text-[#111111]">
                  {activeListing.productTitle}
                </h2>
              </div>

              <div className="flex items-center gap-2 text-[12px]">
                <span className="h-4 w-4 rounded-full border border-black/15" style={{ backgroundColor: activeListing.colourHex }} />
                <span>Color: <b>{activeListing.colourName}</b></span>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {SIZES.map(sz => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSelectedSize(sz)}
                    className={`h-8 border text-[11.5px] font-medium ${
                      selectedSize === sz ? 'border-[#111111] bg-[#111111] text-white' : 'border-[#d6d0c6] bg-white text-[#111111]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>

              <div className="flex h-10 w-full items-center justify-center gap-2 bg-[#111111] text-[11.5px] font-semibold uppercase tracking-[0.14em] text-white">
                <ShoppingBag size={13} />Add to Bag
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE 3: COMPACT #01–#15 WEBSITE INDEX GRID (ALL APPROVED SLOTS AT ONCE)
          ===================================================================== */}
      {layout === 'index_grid' && (
        <div
          className="rounded-2xl border border-[var(--cva-hairline)] bg-[var(--cva-surface)] p-4"
          data-testid="cva-web-index-grid"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cva-hairline)] pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-[var(--cva-primary-bg)] px-2.5 py-0.5 font-mono text-[12px] font-bold text-[var(--cva-primary-ink)]">
                {activeListing.sku}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--cva-label)]">
                <span className="h-3 w-3 rounded-full border border-black/20" style={{ backgroundColor: activeListing.colourHex }} />
                {activeListing.colourName}
              </span>
              <span className="text-[12.5px] text-[var(--cva-label-2)]">· {activeListing.productTitle}</span>
            </div>
            <span className="font-mono text-[11px] font-semibold text-[var(--cva-green-ink)]">
              Approved Website Sequence (#01 → #15)
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {cells.map(cell => {
              if (cell.kind === 'pinned') {
                return (
                  <div key={`idx-pin-${cell.position}`} className="overflow-hidden rounded-[14px] border border-dashed border-[var(--cva-hairline)]">
                    <PinnedStorefrontCard
                      cell={cell}
                      fabric={activeListing.fabric}
                      gsm={activeListing.gsm}
                      showIndexBadge={showIndexBadges}
                    />
                  </div>
                )
              }
              if (cell.kind === 'pending') {
                return (
                  <div key={`idx-gap-${cell.position}`} className="overflow-hidden rounded-[14px]">
                    <PendingSlotPlaceholder cell={cell} onGoApprove={onBackToApprovalGrid} />
                  </div>
                )
              }
              return (
                <button
                  key={`idx-app-${cell.position}`}
                  type="button"
                  onClick={() => openZoomForCell(cell)}
                  className="group flex flex-col overflow-hidden rounded-[14px] border border-emerald-500/40 bg-white text-left shadow-sm transition hover:-translate-y-0.5 dark:bg-[#191714]"
                  data-website-slot={cell.position}
                  data-slot-kind="approved"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#f5f2ed]">
                    <StorefrontImg src={cell.src} alt={cell.altText} />
                    {showIndexBadges && (
                      <span className="absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        #{pad(cell.position)}
                      </span>
                    )}
                    <span className="absolute right-2 top-2 rounded-full bg-[#22c55e] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-[#052e16]">
                      Live #{pad(cell.position)}
                    </span>
                  </div>
                  <div className="px-2.5 py-2">
                    <div className="truncate text-[12px] font-semibold text-[var(--cva-label)]">
                      #{pad(cell.position)} {cell.shortTitle}
                    </div>
                    <div className="truncate font-mono text-[10.5px] text-[var(--cva-label-2)]">
                      {cell.slotCode}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* PhotoSwipe-Style Storefront Zoom Lightbox */}
      {zoomedCell &&
        typeof document !== 'undefined' &&
        document.body &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-black/92 p-4 backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            aria-label={`Website image preview ${pad(zoomedCell.position)}`}
            onClick={() => setZoomCellIndex(null)}
            data-testid="cva-web-zoom-modal"
          >
            <div className="mb-3 flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 font-mono text-[12px] font-semibold text-white">
              <span>#{pad(zoomedCell.position)} · {zoomedCell.title}</span>
              <span className="opacity-45">·</span>
              <span>
                {(zoomCellIndex ?? 0) + 1} / {zoomableCells.length}
              </span>
            </div>

            <div className="relative flex max-h-[78vh] max-w-[90vw] items-center justify-center" onClick={e => e.stopPropagation()}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomedCell.src}
                alt={zoomedCell.altText}
                className="max-h-[78vh] max-w-[90vw] object-contain shadow-2xl"
              />
            </div>

            {/* Bottom-center circular < × > controls mirroring saadaa.in PhotoSwipe */}
            <div className="mt-4 flex items-center gap-3" onClick={e => e.stopPropagation()}>
              <button
                type="button"
                aria-label="Previous website photo"
                onClick={() => setZoomCellIndex(i => (i === null ? null : (i - 1 + zoomableCells.length) % zoomableCells.length))}
                disabled={zoomableCells.length <= 1}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#111111] shadow-lg transition hover:scale-105 disabled:opacity-35"
              >
                <ChevronLeft size={20} />
              </button>
              <button
                type="button"
                aria-label="Close zoom preview"
                onClick={() => setZoomCellIndex(null)}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#111111] shadow-lg transition hover:scale-105"
              >
                <X size={20} />
              </button>
              <button
                type="button"
                aria-label="Next website photo"
                onClick={() => setZoomCellIndex(i => (i === null ? null : (i + 1) % zoomableCells.length))}
                disabled={zoomableCells.length <= 1}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#111111] shadow-lg transition hover:scale-105"
              >
                <ChevronRight size={20} />
              </button>
            </div>
          </div>,
          document.body,
        )}
    </section>
  )
}
