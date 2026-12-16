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

export function quickNotesForChannel(channel?: ApprovalChannel): Array<{ label: string; text: string }> {
  return channel === 'lifestyle' ? LIFESTYLE_QUICK_NOTES : QUICK_NOTES
}

export const DELTA_PASS = 1.5

export function noteRequiredMessage(decision: SlotDecision, batch = false): string | null {
  if (decision === 'approved') return null
  if (batch) return `Add a brief batch ${decision === 'rework' ? 'rework' : 'rejection'} note`
  return decision === 'rework'
    ? 'Add a brief rework note in the review box before returning.'
    : 'Add a brief rejection reason in the review box before rejecting.'
}

const storageKey = (key: string) => `lister:cv-slot-reviews:${key}`

function readStored(key: string): Record<number, SlotReview> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(storageKey(key))
    return raw ? (JSON.parse(raw) as Record<number, SlotReview>) : {}
  } catch {
    return {}
  }
}

interface Options {
  idempotencyKey: string
  serverStatus: 'pending_review' | 'approved' | 'rejected' | 'superseded'
  incoming: Array<{ position: number; version?: number }>
  /** Slots flagged by an earlier Final Rework on this transfer (closed listings only). */
  flaggedPositions: number[]
}

/**
 * Slot decisions for one transfer. While a listing waits for Final Approval the decisions are local
 * and editable; once the server has decided, the statuses are derived from the server outcome.
 */
export function useSlotReviews({ idempotencyKey, serverStatus, incoming, flaggedPositions }: Options) {
  const [local, setLocal] = useState<Record<number, SlotReview>>({})
  const editable = serverStatus === 'pending_review'

  useEffect(() => {
    setLocal(readStored(idempotencyKey))
  }, [idempotencyKey])

  const persist = useCallback(
    (next: Record<number, SlotReview>) => {
      setLocal(next)
      try {
        window.localStorage.setItem(storageKey(idempotencyKey), JSON.stringify(next))
      } catch {
        /* storage full or blocked: decisions still work for this visit */
      }
    },
    [idempotencyKey],
  )

  const reviews = useMemo(() => {
    const out = new Map<number, SlotReview>()
    for (const m of incoming) {
      const saved = local[m.position]
      if (editable) out.set(m.position, saved ?? { status: 'in_review', history: [] })
      else if (serverStatus === 'approved') out.set(m.position, { status: 'approved', note: saved?.note, history: saved?.history ?? [] })
      else if (serverStatus === 'rejected') {
        const flagged = flaggedPositions.includes(m.position)
        out.set(m.position, { status: flagged ? (saved?.status === 'rejected' ? 'rejected' : 'rework') : 'approved', note: saved?.note, history: saved?.history ?? [] })
      } else out.set(m.position, { status: saved?.status ?? 'in_review', note: saved?.note, history: saved?.history ?? [] })
    }
    return out
  }, [incoming, local, editable, serverStatus, flaggedPositions])

  const decide = useCallback(
    (positions: number[], decision: SlotDecision, note: string, reviewer: string, role: string) => {
      if (!editable) return
      const now = new Date().toISOString()
      const next = { ...local }
      for (const pos of positions) {
        const prev = next[pos] ?? { status: 'in_review' as SlotStatus, history: [] }
        const entry: SlotReviewEntry = {
          id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          decision,
          note:
            note.trim() ||
            (decision === 'approved' ? 'Approved on the Lister UI Canvas.' : decision === 'rework' ? 'Rework requested by Final Approver.' : 'Rejected by Final Approver.'),
          reviewer,
          role,
          timestamp: now,
          version: incoming.find(m => m.position === pos)?.version,
          source: 'lister',
        }
        next[pos] = { status: decision, note: note.trim() || undefined, history: [entry, ...prev.history] }
      }
      persist(next)
    },
    [editable, local, persist, incoming],
  )

  const reset = useCallback((positions: number[]) => {
    if (!editable) return
    const next = { ...local }
    for (const pos of positions) {
      const prev = next[pos]
      if (prev) next[pos] = { status: 'in_review', history: prev.history }
    }
    persist(next)
  }, [editable, local, persist])

  const counts = useMemo(() => {
    const c: Record<SlotFilter, number> = { in_review: 0, approved: 0, rework: 0, rejected: 0, all: 0 }
    for (const r of reviews.values()) {
      c[r.status] += 1
      c.all += 1
    }
    return c
  }, [reviews])

  return { reviews, counts, decide, reset, editable }
}
