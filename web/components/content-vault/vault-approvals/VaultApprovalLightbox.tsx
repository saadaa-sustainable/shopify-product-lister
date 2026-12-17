'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
  Undo2,
  UploadCloud,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { getShopifySlotMeta } from './pdp-index'
import {
  ACTION_FEEDBACK,
  DELTA_PASS,
  STATUS_LABEL,
  quickNotesForChannel,
  type ApprovalChannel,
  type BorderActionTone,
  type SlotDecision,
  type SlotFilter,
  type SlotReview,
} from './status'
import type { QueueSlot } from './VaultSlotReview'
import './vault-approvals.css'

const pad = (n: number) => String(n).padStart(2, '0')
const BURST_DURATION_MS = 700
const AUTO_ADVANCE_DELAY_MS = 640

export interface VaultApprovalLightboxProps {
  open: boolean
  onClose: () => void
  slots: QueueSlot[]
  selectedPosition: number
  onSelectPosition: (pos: number) => void
  reviews: Map<number, SlotReview>
  counts: Record<SlotFilter, number>
  channel: ApprovalChannel
  sku: string
  productTitle: string
  colourName: string
  colourHex: string
  editable: boolean
  autoAdvance: boolean
  onAutoAdvance: (v: boolean) => void
  onDecide: (position: number, decision: SlotDecision, note: string) => string | null
  onReset: (position: number) => void
  canFinalApprove: boolean
  finalReworkCount: number
  busy: boolean
  onFinalApprove?: () => void
  onFinalRework?: () => void
  targetKind?: string
  itemId: string
}

interface ActionBurst {
  tone: BorderActionTone
  label: string
  seq: number
}

export function VaultApprovalLightbox({
  open,
  onClose,
  slots,
  selectedPosition,
  onSelectPosition,
  reviews,
  counts,
  channel,
  sku,
  productTitle,
  colourName,
  colourHex,
  editable,
  autoAdvance,
  onAutoAdvance,
  onDecide,
  onReset,
  canFinalApprove,
  finalReworkCount,
  busy,
  onFinalApprove,
  onFinalRework,
  targetKind,
  itemId,
}: VaultApprovalLightboxProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const noteInputRef = useRef<HTMLInputElement>(null)
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const burstSeqRef = useRef(0)

  const [zoomed, setZoomed] = useState(false)
  const [panOrigin, setPanOrigin] = useState({ x: 50, y: 50 })
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [pendingDecision, setPendingDecision] = useState<Exclude<SlotDecision, 'approved'> | null>(null)
  const [burst, setBurst] = useState<ActionBurst | null>(null)

  const currentIdx = Math.max(0, slots.findIndex(s => s.position === selectedPosition))
  const slot = slots[currentIdx] ?? slots[0]
  const review = slot ? reviews.get(slot.position) : undefined
  const quickNotes = quickNotesForChannel(channel)

  const clearTimers = useCallback(() => {
    if (burstTimerRef.current) {
      clearTimeout(burstTimerRef.current)
      burstTimerRef.current = null
    }
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current)
      advanceTimerRef.current = null
    }
  }, [])

  useEffect(() => () => clearTimers(), [clearTimers])

  // Lock page scroll & capture focus when full-screen opens.
  useEffect(() => {
    if (!open || typeof document === 'undefined') return
    const prevOverflow = document.body.style.overflow
    const opener = document.activeElement as HTMLElement | null
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()
    return () => {
      document.body.style.overflow = prevOverflow
      if (opener && document.contains(opener)) opener.focus()
    }
  }, [open])

  // Reset per-image transient state whenever slot changes so the next image starts fresh.
  useEffect(() => {
    if (burstTimerRef.current) {
      clearTimeout(burstTimerRef.current)
      burstTimerRef.current = null
    }
    setBurst(null)
    setZoomed(false)
    setPanOrigin({ x: 50, y: 50 })
    setNote('')
    setError('')
    setPendingDecision(null)
  }, [slot?.position])

  const triggerBurst = useCallback((tone: BorderActionTone) => {
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current)
    burstSeqRef.current += 1
    setBurst({ tone, label: ACTION_FEEDBACK[tone].label, seq: burstSeqRef.current })
    burstTimerRef.current = setTimeout(() => {
      setBurst(null)
      burstTimerRef.current = null
    }, BURST_DURATION_MS)
  }, [])

  const stepSlot = useCallback(
    (delta: -1 | 1) => {
      if (slots.length <= 1) return
      if (advanceTimerRef.current) {
        clearTimeout(advanceTimerRef.current)
        advanceTimerRef.current = null
      }
      const next = slots[(currentIdx + delta + slots.length) % slots.length]
      if (next) onSelectPosition(next.position)
    },
    [slots, currentIdx, onSelectPosition],
  )

  const handleSelectSlot = useCallback(
    (pos: number) => {
      if (advanceTimerRef.current) {
        clearTimeout(advanceTimerRef.current)
        advanceTimerRef.current = null
      }
      onSelectPosition(pos)
    },
    [onSelectPosition],
  )

  const handleDecide = useCallback(
    (decision: SlotDecision, overrideNote?: string) => {
      if (!slot || !editable) return
      const text = (overrideNote ?? note).trim()
      const err = onDecide(slot.position, decision, text)
      if (err) {
        setError(err)
        if (decision !== 'approved') setPendingDecision(decision)
        requestAnimationFrame(() => noteInputRef.current?.focus())
        return
      }
      setError('')
      setNote('')
      setPendingDecision(null)
      triggerBurst(decision)

      if (autoAdvance && slots.length > 1) {
        if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current)
        const nextWaiting =
          slots.slice(currentIdx + 1).find(s => reviews.get(s.position)?.status === 'in_review') ??
          slots.find(s => s.position !== slot.position && reviews.get(s.position)?.status === 'in_review')
        if (nextWaiting) {
          advanceTimerRef.current = setTimeout(() => {
            onSelectPosition(nextWaiting.position)
            advanceTimerRef.current = null
          }, AUTO_ADVANCE_DELAY_MS)
        }
      }
    },
    [slot, editable, note, onDecide, triggerBurst, autoAdvance, slots, currentIdx, reviews, onSelectPosition],
  )

  const handleReset = useCallback(() => {
    if (!slot || !editable) return
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current)
      advanceTimerRef.current = null
    }
    onReset(slot.position)
    setError('')
    setPendingDecision(null)
    triggerBurst('reset')
  }, [slot, editable, onReset, triggerBurst])

  const appendQuickNote = useCallback((text: string) => {
    setError('')
    setNote(prev => {
      const t = prev.trim()
      if (!t) return text
      if (t.includes(text)) return t
      return `${t} · ${text}`
    })
    requestAnimationFrame(() => noteInputRef.current?.focus())
  }, [])

  // Keyboard shortcuts inside full screen (disabled while typing in note input, except Escape).
  useEffect(() => {
    if (!open || !slot) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      const inField = Boolean(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT'))

      if (e.key === 'Escape') {
        e.preventDefault()
        if (inField) {
          target?.blur()
          dialogRef.current?.focus()
        } else {
          clearTimers()
          onClose()
        }
        return
      }
      if (inField) return

      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        stepSlot(-1)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        stepSlot(1)
      } else if (e.key.toLowerCase() === 'z') {
        e.preventDefault()
        setZoomed(z => !z)
      } else if (editable && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        handleDecide('approved')
      } else if (editable && e.key.toLowerCase() === 'r') {
        e.preventDefault()
        handleDecide('rework')
      } else if (editable && e.key.toLowerCase() === 'x') {
        e.preventDefault()
        handleDecide('rejected')
      } else if (editable && e.key.toLowerCase() === 'u' && review && review.status !== 'in_review') {
        e.preventDefault()
        handleReset()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, slot, editable, review, stepSlot, handleDecide, handleReset, onClose, clearTimers])

  if (!open || !slot || !review) return null

  const activeTone: BorderActionTone | 'in_review' = burst ? burst.tone : review.status
  const deltaPass = typeof slot.deltaE00 === 'number' && slot.deltaE00 <= DELTA_PASS
  const imgBroken = !slot.src || brokenUrl === slot.src
  const slotMeta = getShopifySlotMeta(slot.position, slot.slotCode)
  const isLiveShopify = targetKind === 'shopify-live'

  const handleImageMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!zoomed) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100))
    setPanOrigin({ x, y })
  }

  const content = (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Full-screen approval for ${productTitle} — slot ${pad(slot.position)} ${slot.slotCode}`}
      className="cva-fs"
      data-testid={`cva-fs-${itemId}`}
      data-action-border={activeTone}
    >
      {/* Perimeter ambient color glow keyed to the approver's action */}
      <div
        key={`aura-${burst?.seq ?? 'idle'}`}
        className="cva-fs-aura"
        data-tone={activeTone}
        data-burst={burst ? 'true' : 'false'}
        aria-hidden="true"
      />

      {/* Minimal Top Info HUD */}
      <header className="relative z-20 flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#12110f]/90 px-4 backdrop-blur-md sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.05em] text-white">
            Shopify #{pad(slot.position)} · {slotMeta.segmentLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-white/80">
            <span className="h-2.5 w-2.5 rounded-full border border-white/30" style={{ backgroundColor: colourHex }} />
            <span className="hidden sm:inline">{sku} ·</span>
            <span>{colourName}</span>
          </span>
          <span className="text-white/25">/</span>
          <span className="truncate text-[13.5px] font-semibold text-white">
            {slotMeta.shortTitle}
            <span className="ml-1.5 font-mono text-[11px] font-normal text-white/60">{slot.slotCode}</span>
            {slot.version ? <span className="ml-1.5 font-mono text-[11px] font-normal text-white/60">v{slot.version}</span> : null}
          </span>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold cva-pill-${review.status}`}
            data-testid={`cva-fs-status-${itemId}`}
          >
            {STATUS_LABEL[review.status]}
          </span>
          {typeof slot.deltaE00 === 'number' && (
            <span
              className={`hidden rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums md:inline ${
                deltaPass ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              ΔE₀₀ {slot.deltaE00.toFixed(2)}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden font-mono text-[11px] text-white/50 lg:inline">
            A Approve · R Rework · X Reject · ←→ Step · Z Zoom · Esc Close
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[11.5px] font-semibold tabular-nums text-white/90">
            {currentIdx + 1} / {slots.length}
          </span>
          <button
            type="button"
            onClick={() => { clearTimers(); onClose() }}
            aria-label="Close full-screen approval"
            className="cva-fs-pill h-8 w-8"
            data-testid={`cva-fs-close-${itemId}`}
          >
            <X size={16} />
          </button>
        </div>
      </header>

      {/* Center Stage: Full-Screen Image with Action-Colored Border Animation */}
      <main className="relative z-10 flex min-h-0 flex-1 items-center justify-center overflow-hidden px-4 py-3 sm:px-14 sm:py-4">
        {slots.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => stepSlot(-1)}
              aria-label="Previous image (Left Arrow)"
              className="cva-fs-pill absolute left-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 sm:inline-flex"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              onClick={() => stepSlot(1)}
              aria-label="Next image (Right Arrow)"
              className="cva-fs-pill absolute right-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 sm:inline-flex"
            >
              <ChevronRight size={18} />
            </button>
          </>
        )}

        {/* Action confirmation stamp during burst */}
        <AnimatePresence>
          {burst && (
            <motion.div
              key={`stamp-${burst.seq}`}
              initial={{ opacity: 0, y: -12, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.94 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="cva-fs-stamp pointer-events-none absolute top-4 left-1/2 z-30 -translate-x-1/2 flex items-center gap-1.5"
              data-tone={burst.tone}
              data-testid={`cva-fs-burst-${itemId}`}
              role="status"
            >
              {burst.tone === 'approved' && <CheckCircle2 size={15} strokeWidth={2.4} />}
              {burst.tone === 'rework' && <RotateCcw size={15} strokeWidth={2.4} />}
              {burst.tone === 'rejected' && <XCircle size={15} strokeWidth={2.4} />}
              {burst.tone === 'reset' && <Undo2 size={15} strokeWidth={2.4} />}
              <span>{burst.label}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Image frame with animated action-colored border */}
        <div
          key={`frame-${burst?.seq ?? 'steady'}`}
          className="cva-border-frame flex max-h-full max-w-full items-center justify-center"
          data-tone={activeTone}
          data-burst={burst ? 'true' : 'false'}
          data-testid={`cva-fs-frame-${itemId}`}
        >
          <div
            onClick={() => !imgBroken && setZoomed(z => !z)}
            onMouseMove={handleImageMove}
            className={`cva-border-inner relative flex max-h-[calc(100vh-270px)] max-w-[min(92vw,920px)] items-center justify-center select-none ${
              imgBroken ? '' : zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
            }`}
          >
            {imgBroken ? (
              <div className="flex h-[320px] w-[260px] flex-col items-center justify-center gap-2 p-6 text-center text-white/60">
                <span className="font-mono text-[13px] font-semibold">{pad(slot.position)} · {slot.slotCode}</span>
                <span className="text-[12px]">Preview image unavailable</span>
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={slot.src}
                alt={`${productTitle} — ${pad(slot.position)} ${slot.slotCode}`}
                draggable={false}
                onError={() => setBrokenUrl(slot.src ?? null)}
                style={{
                  transform: zoomed ? 'scale(1.85)' : 'scale(1)',
                  transformOrigin: `${panOrigin.x}% ${panOrigin.y}%`,
                }}
                className="block max-h-[calc(100vh-270px)] max-w-full object-contain transition-transform duration-200 ease-out"
              />
            )}

            {review.note && (review.status === 'rework' || review.status === 'rejected') && (
              <div
                className={`pointer-events-none absolute inset-x-3 bottom-3 rounded-lg px-3 py-1.5 text-[12px] font-medium backdrop-blur-md ${
                  review.status === 'rejected'
                    ? 'bg-red-600/90 text-white'
                    : 'bg-amber-500/95 text-[#1c1002]'
                }`}
              >
                <b className="mr-1 uppercase tracking-wide">{STATUS_LABEL[review.status]}:</b>
                {review.note}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Lower-Side Dock: Filmstrip + Note/Quick Chips + ALL Action Buttons */}
      <footer className="cva-fs-dock shrink-0 px-3 py-2.5 sm:px-5 sm:py-3" data-testid={`cva-fs-dock-${itemId}`}>
        <div className="mx-auto flex max-w-[1180px] flex-col gap-2.5">
          {/* Filmstrip + Listing Progress */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5" aria-label="Slot strip">
              {slots.map(s => {
                const r = reviews.get(s.position)
                const isSel = s.position === slot.position
                const st = r?.status ?? 'in_review'
                return (
                  <button
                    key={s.position}
                    type="button"
                    onClick={() => handleSelectSlot(s.position)}
                    title={`${pad(s.position)} · ${s.slotCode} (${STATUS_LABEL[st]})`}
                    className={`relative h-11 w-9 shrink-0 overflow-hidden rounded-md border transition ${
                      isSel
                        ? 'scale-105 border-white ring-2 ring-white/90'
                        : st === 'approved'
                          ? 'border-emerald-400/70 opacity-85 hover:opacity-100'
                          : st === 'rework'
                            ? 'border-amber-400/80 opacity-90 hover:opacity-100'
                            : st === 'rejected'
                              ? 'border-red-400/80 opacity-90 hover:opacity-100'
                              : 'border-white/18 opacity-65 hover:opacity-100'
                    }`}
                    data-testid={`cva-fs-thumb-${itemId}-${s.position}`}
                  >
                    {s.src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.src} alt={pad(s.position)} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center bg-white/10 font-mono text-[9px] text-white/70">{pad(s.position)}</span>
                    )}
                    {st !== 'in_review' && (
                      <span
                        className={`absolute right-0.5 top-0.5 h-2 w-2 rounded-full ring-1 ring-black/60 ${
                          st === 'approved' ? 'bg-emerald-400' : st === 'rework' ? 'bg-amber-400' : 'bg-red-500'
                        }`}
                      />
                    )}
                    <span className="absolute inset-x-0 bottom-0 bg-black/55 text-center font-mono text-[8.5px] leading-tight text-white">
                      {pad(s.position)}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="hidden shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums text-white/75 md:flex">
              <span className="text-emerald-400">{counts.approved} approved</span>
              <span className="opacity-30">·</span>
              <span className="text-amber-300">{counts.rework} rework</span>
              <span className="opacity-30">·</span>
              <span className="text-red-400">{counts.rejected} rejected</span>
              <span className="opacity-30">·</span>
              <span>{counts.in_review} waiting</span>
            </div>
          </div>

          {/* Note Input + Quick Note Chips (when editable) */}
          {editable && (
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={noteInputRef}
                  type="text"
                  value={note}
                  onChange={e => {
                    setNote(e.target.value)
                    if (error) setError('')
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && pendingDecision && note.trim()) {
                      e.preventDefault()
                      handleDecide(pendingDecision, note)
                    }
                  }}
                  placeholder={
                    pendingDecision
                      ? `Type ${pendingDecision === 'rework' ? 'rework' : 'rejection'} note and press Enter…`
                      : 'Review note (required for Rework / Reject)…'
                  }
                  aria-label="Full-screen review note"
                  data-error={error ? 'true' : 'false'}
                  data-testid={`cva-fs-note-${itemId}`}
                  className="cva-fs-input h-[34px] min-w-[200px] flex-1 px-3 text-[12.5px]"
                />
                <div className="flex flex-wrap items-center gap-1">
                  {quickNotes.map(q => (
                    <button
                      key={q.label}
                      type="button"
                      className="cva-fs-chip"
                      onClick={() => appendQuickNote(q.text)}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
              {error && (
                <p role="alert" className="m-0 text-[11.5px] font-medium text-amber-300" data-testid={`cva-fs-error-${itemId}`}>
                  {error}
                </p>
              )}
            </div>
          )}

          {/* ALL Action Buttons Docked at the Lower Side */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Left cluster: Navigation, Zoom & Auto-advance */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                className="cva-fs-pill h-9 px-3"
                onClick={() => stepSlot(-1)}
                disabled={slots.length <= 1}
                aria-label="Previous slot"
                data-testid={`cva-fs-prev-${itemId}`}
              >
                <ChevronLeft size={15} />
                <span className="hidden sm:inline">Prev</span>
              </button>
              <button
                type="button"
                className="cva-fs-pill h-9 px-3"
                onClick={() => stepSlot(1)}
                disabled={slots.length <= 1}
                aria-label="Next slot"
                data-testid={`cva-fs-next-${itemId}`}
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight size={15} />
              </button>
              <button
                type="button"
                className="cva-fs-pill h-9 px-3"
                aria-pressed={zoomed}
                disabled={imgBroken}
                onClick={() => setZoomed(z => !z)}
                title="Toggle 1.8× zoom (Z)"
              >
                {zoomed ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
                <span className="hidden sm:inline">{zoomed ? '1.8×' : 'Zoom'}</span>
              </button>
              {editable && (
                <label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] text-white/75">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoAdvance}
                    aria-label="Auto-advance in full screen"
                    className="cva-toggle"
                    onClick={() => onAutoAdvance(!autoAdvance)}
                  />
                  <span className="hidden md:inline">Auto-advance</span>
                </label>
              )}
            </div>

            {/* Center cluster: Primary Approver Action Buttons */}
            {editable ? (
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Image approval actions">
                <button
                  type="button"
                  className="cva-btn cva-btn-approve h-10 px-4 text-[12.5px] sm:px-5"
                  onClick={() => handleDecide('approved')}
                  data-testid={`cva-fs-approve-${itemId}`}
                >
                  <CheckCircle2 size={16} strokeWidth={2.3} />
                  <span>Approve</span>
                  <kbd className="hidden rounded bg-black/15 px-1.5 py-0.5 font-mono text-[10px] sm:inline">A</kbd>
                </button>
                <button
                  type="button"
                  className="cva-btn cva-btn-rework h-10 px-4 text-[12.5px] sm:px-5"
                  onClick={() => handleDecide('rework')}
                  data-testid={`cva-fs-rework-${itemId}`}
                >
                  <RotateCcw size={16} strokeWidth={2.3} />
                  <span>Rework</span>
                  <kbd className="hidden rounded bg-black/15 px-1.5 py-0.5 font-mono text-[10px] sm:inline">R</kbd>
                </button>
                <button
                  type="button"
                  className="cva-btn cva-btn-reject h-10 px-4 text-[12.5px] sm:px-5"
                  onClick={() => handleDecide('rejected')}
                  data-testid={`cva-fs-reject-${itemId}`}
                >
                  <XCircle size={16} strokeWidth={2.3} />
                  <span>Reject</span>
                  <kbd className="hidden rounded bg-black/20 px-1.5 py-0.5 font-mono text-[10px] sm:inline">X</kbd>
                </button>
                {review.status !== 'in_review' && (
                  <button
                    type="button"
                    className="cva-fs-pill h-10 px-3.5"
                    onClick={handleReset}
                    title="Undo decision (U)"
                    data-testid={`cva-fs-undo-${itemId}`}
                  >
                    <Undo2 size={14} />
                    <span>Undo</span>
                  </button>
                )}
              </div>
            ) : (
              <span className="text-[12px] text-white/65">
                Listing closed ({STATUS_LABEL[review.status]})
              </span>
            )}

            {/* Right cluster: Final Gate actions & Done */}
            <div className="flex flex-wrap items-center gap-1.5">
              {editable && finalReworkCount > 0 && onFinalRework && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => { clearTimers(); onClose(); onFinalRework() }}
                  className="cva-btn cva-btn-rework h-9 px-3 text-[11.5px]"
                  data-testid={`cva-fs-final-rework-${itemId}`}
                >
                  <RotateCcw size={13} />
                  <span>Final Rework ({finalReworkCount})</span>
                </button>
              )}
              {editable && canFinalApprove && onFinalApprove && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => { clearTimers(); onClose(); onFinalApprove() }}
                  className="cva-btn cva-btn-approve h-9 px-3.5 text-[11.5px]"
                  data-testid={`cva-fs-final-approve-${itemId}`}
                >
                  {busy ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : isLiveShopify ? (
                    <UploadCloud size={13} />
                  ) : (
                    <CheckCircle2 size={13} />
                  )}
                  <span>{isLiveShopify ? 'Upload to Shopify' : 'Final Approval'}</span>
                </button>
              )}
              <button
                type="button"
                className="cva-fs-pill h-9 px-3.5"
                onClick={() => { clearTimers(); onClose() }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(content, document.body)
  }
  return content
}
