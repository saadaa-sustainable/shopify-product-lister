'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

/**
 * Vault-style universal approvals for the Lister UI Canvas (E-Com & Lifestyle).
 *
 * Mirrored (not imported) from the SAADAA Content Vault so the two apps stay separate:
 *   AssetStatus / AdminDecision / MediaReviewEntry  → src/types/vault.ts
 *   getStatusLabel / getStatusPillClasses           → src/lib/mediaResolver.ts
 *   QUICK_NOTES, "note required for rework/reject"  → src/pages/AdminPanelPage.tsx
 *
 * Decisions are made per incoming slot, exactly like the Vault Admin Approval Center. They are a
 * review layer on top of the existing Lister contract: nothing new is sent to the server. When the
 * Final Approver is done, the slot decisions become the existing actions:
 *   every incoming slot Approved          → Final Approval (unchanged endpoint)
 *   any slot Rework / Rejected (+ notes)  → Final Rework items (unchanged endpoint)
 * Slot decisions are kept in this browser (localStorage) per transfer, so a reload keeps them.
 */

export type SlotStatus = 'in_review' | 'approved' | 'rework' | 'rejected'
export type SlotDecision = Exclude<SlotStatus, 'in_review'>
export type SlotFilter = SlotStatus | 'all'
export type ApprovalChannel = 'ecom' | 'lifestyle'
export type BorderActionTone = SlotDecision | 'reset'

export interface SlotReviewEntry {
  id: string
  decision: SlotDecision
  note: string
  reviewer: string
  role: string
  timestamp: string
  version?: number
  source: 'lister'
}

export interface SlotReview {
  status: SlotStatus
  note?: string
  history: SlotReviewEntry[]
}

export const STATUS_LABEL: Record<SlotStatus, string> = {
  approved: 'Approved',
  in_review: 'Pending Review',
  rework: 'Rework',
  rejected: 'Rejected',
}

export const ACTION_FEEDBACK: Record<BorderActionTone, { label: string; badge: string }> = {
  approved: { label: 'Approved', badge: 'Approved' },
  rework: { label: 'Rework Requested', badge: 'Rework' },
  rejected: { label: 'Rejected', badge: 'Rejected' },
  reset: { label: 'Reset to Pending', badge: 'Pending Review' },
}

export const FILTER_TABS: Array<{ id: SlotFilter; label: string }> = [
  { id: 'in_review', label: 'Waiting for Approval' },
  { id: 'rework', label: 'Rework' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'all', label: 'All' },
]

export const QUICK_NOTES: Array<{ label: string; text: string }> = [
  { label: 'Verified', text: 'Garment drape, framing, and CIE L*a*b* colour accuracy verified for release.' },
  { label: 'Colour drift', text: 'Colour drifts beyond ΔE₀₀ ≤ 1.5 — recalibrate white balance to match swatch.' },
  { label: 'Reframe crop', text: 'Adjust framing and top/bottom studio margin before resubmitting.' },
]

export const LIFESTYLE_QUICK_NOTES: Array<{ label: string; text: string }> = [
  { label: 'Verified', text: 'Natural daylight tone, garment colour fidelity, and editorial framing verified.' },
  { label: 'Colour drift', text: 'Garment hue shifts under ambient light — recalibrate colour to match reference swatch.' },
  { label: 'Lighting / mood', text: 'Balance exposure and shadows so fabric texture stays crisp and natural.' },
  { label: 'Reframe crop', text: 'Adjust subject framing and headroom for 3:4 editorial crop.' },
]

export function quickNotesForChannel(channel?: ApprovalChannel | 'all'): Array<{ label: string; text: string }> {
  if (channel === 'lifestyle') return LIFESTYLE_QUICK_NOTES
  if (channel === 'all') {
    return [
      QUICK_NOTES[0],
      QUICK_NOTES[1],
      LIFESTYLE_QUICK_NOTES[2],
      QUICK_NOTES[2],
    ]
  }
  return QUICK_NOTES
}

export const DELTA_PASS = 1.5

export function noteRequiredMessage(decision: SlotDecision, batch = false): string | null {
  if (decision === 'approved') return null
  if (batch) return `Add a brief batch ${decision === 'rework' ? 'rework' : 'rejection'} note`
  return decision === 'rework'
    ? 'Add a brief rework note in the review box before returning.'
    : 'Add a brief rejection reason in the review box before rejecting.'
}

export const slotStorageKey = (key: string) => `lister:cv-slot-reviews:${key}`

export function readStoredSlotReviews(key: string): Record<number, SlotReview> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(slotStorageKey(key))
    return raw ? (JSON.parse(raw) as Record<number, SlotReview>) : {}
  } catch {
    return {}
  }
}

export function writeStoredSlotReviews(key: string, next: Record<number, SlotReview>): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(slotStorageKey(key), JSON.stringify(next))
  } catch {
    /* storage full or blocked: decisions still work for this visit */
  }
}

export interface ListingSlotDescriptor {
  idempotencyKey: string
  serverStatus: 'pending_review' | 'approved' | 'rejected' | 'superseded'
  incoming: Array<{ position: number; version?: number }>
  flaggedPositions: number[]
  /** Positions explicitly marked Rejected (vs Rework) on the server, so Rejected counts stay exact across browsers. */
  rejectedPositions?: number[]
}

const VALID_STATUSES = new Set<SlotStatus>(['in_review', 'approved', 'rework', 'rejected'])

function cleanReview(saved: SlotReview | undefined): SlotReview {
  if (!saved || !VALID_STATUSES.has(saved.status)) return { status: 'in_review', history: saved?.history ?? [] }
  return saved
}

export function deriveListingReviews(
  desc: ListingSlotDescriptor,
  local: Record<number, SlotReview>,
): Map<number, SlotReview> {
  const editable = desc.serverStatus === 'pending_review'
  const out = new Map<number, SlotReview>()
  for (const m of desc.incoming) {
    const saved = local[m.position]
    if (editable) out.set(m.position, cleanReview(saved))
    else if (desc.serverStatus === 'approved') {
      out.set(m.position, { status: 'approved', note: saved?.note, history: saved?.history ?? [] })
    } else if (desc.serverStatus === 'rejected') {
      const isRejected = desc.rejectedPositions?.includes(m.position) ?? false
      const flagged = desc.flaggedPositions.includes(m.position) || isRejected
      out.set(m.position, {
        status: flagged ? (isRejected || saved?.status === 'rejected' ? 'rejected' : 'rework') : 'approved',
        note: saved?.note,
        history: saved?.history ?? [],
      })
    } else {
      const cleaned = cleanReview(saved)
      out.set(m.position, { status: cleaned.status, note: cleaned.note, history: cleaned.history })
    }
  }
  return out
}

export function countListingReviews(reviews: Map<number, SlotReview>): Record<SlotFilter, number> {
  const c: Record<SlotFilter, number> = { in_review: 0, approved: 0, rework: 0, rejected: 0, all: 0 }
  for (const r of reviews.values()) {
    const st: SlotStatus = VALID_STATUSES.has(r.status) ? r.status : 'in_review'
    c[st] += 1
    c.all += 1
  }
  return c
}

function buildReviewEntry(
  decision: SlotDecision,
  note: string,
  reviewer: string,
  role: string,
  now: string,
  version?: number,
): SlotReviewEntry {
  return {
    id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    decision,
    note:
      note.trim() ||
      (decision === 'approved'
        ? 'Approved on the Lister UI Canvas.'
        : decision === 'rework'
          ? 'Rework requested by Final Approver.'
          : 'Rejected by Final Approver.'),
    reviewer,
    role,
    timestamp: now,
    version,
    source: 'lister',
  }
}

/**
 * Multi-listing slot decision store shared across the UI Canvas Landing Grid, Full-Screen Lightbox,
 * and PDP Canvas cards. Reads/writes the same `lister:cv-slot-reviews:<idempotencyKey>` keys so
 * decisions stay 100% synced across every view and survive reloads.
 */
export function useMultiListingSlotReviews(listings: ListingSlotDescriptor[], resetNonce = 0) {
  const keysSignature = useMemo(() => listings.map(l => l.idempotencyKey).sort().join('|'), [listings])
  const [storeByKey, setStoreByKey] = useState<Record<string, Record<number, SlotReview>>>({})

  useEffect(() => {
    const loaded: Record<string, Record<number, SlotReview>> = {}
    for (const l of listings) {
      loaded[l.idempotencyKey] = readStoredSlotReviews(l.idempotencyKey)
    }
    setStoreByKey(loaded)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keysSignature, resetNonce])

  const reviewsByKey = useMemo(() => {
    const map = new Map<string, Map<number, SlotReview>>()
    for (const l of listings) {
      map.set(l.idempotencyKey, deriveListingReviews(l, storeByKey[l.idempotencyKey] ?? {}))
    }
    return map
  }, [listings, storeByKey])

  const countsByKey = useMemo(() => {
    const map = new Map<string, Record<SlotFilter, number>>()
    for (const [k, r] of reviewsByKey) {
      map.set(k, countListingReviews(r))
    }
    return map
  }, [reviewsByKey])

  const decideMany = useCallback(
    (
      targets: Array<{ idempotencyKey: string; position: number }>,
      decision: SlotDecision,
      note: string,
      reviewer: string,
      role: string,
    ) => {
      if (targets.length === 0) return
      const byListing = new Map<string, ListingSlotDescriptor>(listings.map(l => [l.idempotencyKey, l]))
      const grouped = new Map<string, number[]>()
      for (const t of targets) {
        const desc = byListing.get(t.idempotencyKey)
        if (!desc || desc.serverStatus !== 'pending_review') continue
        const arr = grouped.get(t.idempotencyKey) ?? []
        if (!arr.includes(t.position)) arr.push(t.position)
        grouped.set(t.idempotencyKey, arr)
      }
      if (grouped.size === 0) return

      const now = new Date().toISOString()
      setStoreByKey(prev => {
        const nextAll = { ...prev }
        for (const [key, positions] of grouped) {
          const desc = byListing.get(key)!
          const nextListing = { ...(prev[key] ?? readStoredSlotReviews(key)) }
          for (const pos of positions) {
            const cur = nextListing[pos] ?? { status: 'in_review' as SlotStatus, history: [] }
            const ver = desc.incoming.find(m => m.position === pos)?.version
            const entry = buildReviewEntry(decision, note, reviewer, role, now, ver)
            nextListing[pos] = { status: decision, note: note.trim() || undefined, history: [entry, ...cur.history] }
          }
          writeStoredSlotReviews(key, nextListing)
          nextAll[key] = nextListing
        }
        return nextAll
      })
    },
    [listings],
  )

  const resetMany = useCallback(
    (targets: Array<{ idempotencyKey: string; position: number }>) => {
      if (targets.length === 0) return
      const byListing = new Map<string, ListingSlotDescriptor>(listings.map(l => [l.idempotencyKey, l]))
      const grouped = new Map<string, number[]>()
      for (const t of targets) {
        const desc = byListing.get(t.idempotencyKey)
        if (!desc || desc.serverStatus !== 'pending_review') continue
        const arr = grouped.get(t.idempotencyKey) ?? []
        if (!arr.includes(t.position)) arr.push(t.position)
        grouped.set(t.idempotencyKey, arr)
      }
      if (grouped.size === 0) return

      setStoreByKey(prev => {
        const nextAll = { ...prev }
        for (const [key, positions] of grouped) {
          const nextListing = { ...(prev[key] ?? readStoredSlotReviews(key)) }
          for (const pos of positions) {
            const cur = nextListing[pos]
            if (cur) nextListing[pos] = { status: 'in_review', history: cur.history }
          }
          writeStoredSlotReviews(key, nextListing)
          nextAll[key] = nextListing
        }
        return nextAll
      })
    },
    [listings],
  )

  return { reviewsByKey, countsByKey, decideMany, resetMany }
}

/**
 * Single-listing hook (kept for backwards compatibility with isolated Canvas usage).
 */
export function useSlotReviews({ idempotencyKey, serverStatus, incoming, flaggedPositions }: ListingSlotDescriptor) {
  const desc = useMemo(
    () => ({ idempotencyKey, serverStatus, incoming, flaggedPositions }),
    [idempotencyKey, serverStatus, incoming, flaggedPositions],
  )
  const [local, setLocal] = useState<Record<number, SlotReview>>({})
  const editable = serverStatus === 'pending_review'

  useEffect(() => {
    setLocal(readStoredSlotReviews(idempotencyKey))
  }, [idempotencyKey])

  const persist = useCallback(
    (next: Record<number, SlotReview>) => {
      setLocal(next)
      writeStoredSlotReviews(idempotencyKey, next)
    },
    [idempotencyKey],
  )

  const reviews = useMemo(() => deriveListingReviews(desc, local), [desc, local])

  const decide = useCallback(
    (positions: number[], decision: SlotDecision, note: string, reviewer: string, role: string) => {
      if (!editable) return
      const now = new Date().toISOString()
      const next = { ...local }
      for (const pos of positions) {
        const prev = next[pos] ?? { status: 'in_review' as SlotStatus, history: [] }
        const entry = buildReviewEntry(
          decision,
          note,
          reviewer,
          role,
          now,
          incoming.find(m => m.position === pos)?.version,
        )
        next[pos] = { status: decision, note: note.trim() || undefined, history: [entry, ...prev.history] }
      }
      persist(next)
    },
    [editable, local, persist, incoming],
  )

  const reset = useCallback(
    (positions: number[]) => {
      if (!editable) return
      const next = { ...local }
      for (const pos of positions) {
        const prev = next[pos]
        if (prev) next[pos] = { status: 'in_review', history: prev.history }
      }
      persist(next)
    },
    [editable, local, persist],
  )

  const counts = useMemo(() => countListingReviews(reviews), [reviews])

  return { reviews, counts, decide, reset, editable }
}
