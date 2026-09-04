'use client'

import { useCallback, useState } from 'react'
import { moveSpanInOrder, type NavRow } from '@/lib/nav-entries'

/**
 * One staged block order for the whole page.
 *
 * Both the structure panel and the item editor can drag, and they are on screen
 * together — so the order has to live in one place or they would show different
 * truths. It is staged locally (surviving a reload, like the item editor's
 * staged edits) and pushed to the theme in a single write.
 */
const STASH = 'home-nav-order'

const read = (): string[] | null => {
  try { const v = localStorage.getItem(STASH); return v ? (JSON.parse(v) as string[]) : null } catch { return null }
}

export interface NavOrder {
  /** Staged order, or null while it matches the theme. */
  draft: string[] | null
  dirty: boolean
  submitting: boolean
  /** Order to render: the staged one, else the theme's. */
  effective: (rows: NavRow[]) => string[]
  /** Moves a block (and all it owns) to sit just before `beforeId`, or last. */
  move: (rows: NavRow[], dragId: string, beforeId: string | null) => void
  discard: () => void
  submit: () => Promise<boolean>
  /** Keeps a staged order only while it still names exactly the theme's blocks. */
  adopt: (rows: NavRow[]) => void
}

export function useNavOrder(onPushed?: () => void): NavOrder {
  const [draft, setDraft] = useState<string[] | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const stage = useCallback((next: string[]) => {
    setDraft(next)
    try { localStorage.setItem(STASH, JSON.stringify(next)) } catch { /* private mode */ }
  }, [])

  const discard = useCallback(() => {
    setDraft(null)
    try { localStorage.removeItem(STASH) } catch { /* ignore */ }
  }, [])

  const effective = useCallback(
    (rows: NavRow[]) => draft ?? rows.map(r => r.id),
    [draft],
  )

  const move = useCallback((rows: NavRow[], dragId: string, beforeId: string | null) => {
    const order = draft ?? rows.map(r => r.id)
    const me = rows.find(r => r.id === dragId)
    const from = order.indexOf(dragId)
    if (!me || from === -1) return
    const to = beforeId === null ? order.length : order.indexOf(beforeId)
    if (to === -1) return
    stage(moveSpanInOrder(order, from, me.span, to))
  }, [draft, stage])

  const adopt = useCallback((rows: NavRow[]) => {
    const staged = read()
    const same = staged
      && staged.length === rows.length
      && [...staged].sort().join() === rows.map(r => r.id).sort().join()
    if (same) setDraft(staged)
    else {
      setDraft(null)
      if (staged) { try { localStorage.removeItem(STASH) } catch { /* ignore */ } }
    }
  }, [])

  const submit = useCallback(async () => {
    if (!draft) return false
    setSubmitting(true)
    try {
      const res = await fetch('/api/shopify/home-nav', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reorder', order: draft }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Could not push the new order')
      discard()
      onPushed?.()
      return true
    } catch {
      return false
    } finally {
      setSubmitting(false)
    }
  }, [draft, discard, onPushed])

  return { draft, dirty: draft !== null, submitting, effective, move, discard, submit, adopt }
}
