'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  emptyStage, isEmpty, pendingCount, stagedRows, moveWithin, nudge, reparent,
  newTempId, type NavStage, type BlockPatch, type StagedAdd,
} from '@/lib/nav-stage'
import type { NavKind, NavRow } from '@/lib/nav-entries'

/**
 * One staged session for the whole drawer. Everything the editor does lands here and nothing
 * reaches the theme until push(), so Discard genuinely undoes a delete.
 *
 * The stash is scoped to the signed-in user and the theme, and stamped with the ids that were
 * live when staging began. A shared, unscoped key meant two people silently adopted each
 * other's half-finished work.
 */
const key = (owner: string, theme: string) => `home-nav-stage:${owner}:${theme}`

export interface NavStageApi {
  stage: NavStage
  rows: NavRow[]
  dirty: boolean
  pending: number
  /** Live ids that vanished since staging began — the stage may no longer apply cleanly. */
  stale: string[]
  edit: (id: string, patch: BlockPatch) => void
  add: (a: Omit<StagedAdd, 'tempId'>) => string
  remove: (id: string) => void
  restore: (id: string) => void
  move: (dragId: string, beforeId: string | null) => void
  bump: (id: string, dir: 'up' | 'down') => void
  moveInto: (id: string, containerId: string) => boolean
  discard: () => void
  isRemoved: (id: string) => boolean
  isAdded: (id: string) => boolean
  isEdited: (id: string) => boolean
}

export function useNavStage(live: NavRow[], owner: string, theme: string): NavStageApi {
  const [stage, setStage] = useState<NavStage>(emptyStage)

  // Adopt the stash once the owner and theme are known.
  useEffect(() => {
    if (!owner || !theme) return
    try {
      const raw = localStorage.getItem(key(owner, theme))
      if (raw) setStage({ ...emptyStage(), ...JSON.parse(raw) as NavStage })
    } catch { /* private mode */ }
  }, [owner, theme])

  const put = useCallback((next: NavStage) => {
    setStage(next)
    if (!owner || !theme) return
    try {
      if (isEmpty(next)) localStorage.removeItem(key(owner, theme))
      else localStorage.setItem(key(owner, theme), JSON.stringify(next))
    } catch { /* private mode */ }
  }, [owner, theme])

  const rows = useMemo(() => stagedRows(live, stage), [live, stage])

  const withBase = (s: NavStage): NavStage =>
    s.baseIds ? s : { ...s, baseIds: live.map(r => r.id), owner, theme }

  const stale = useMemo(() => {
    if (!stage.baseIds) return []
    const now = new Set(live.map(r => r.id))
    const touched = new Set([...Object.keys(stage.edits), ...stage.removes])
    return [...touched].filter(id => !now.has(id) && !id.startsWith('staged:'))
  }, [stage, live])

  const edit = useCallback((id: string, patch: BlockPatch) =>
    put(withBase({ ...stage, edits: { ...stage.edits, [id]: { ...stage.edits[id], ...patch } } })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stage, put, live])

  const add = useCallback((a: Omit<StagedAdd, 'tempId'>) => {
    const tempId = newTempId()
    put(withBase({ ...stage, adds: [...stage.adds, { ...a, tempId }] }))
    return tempId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, put, live])

  const remove = useCallback((id: string) => {
    // A row that only exists in the stage is dropped outright, not marked for deletion.
    if (id.startsWith('staged:')) {
      const { [id]: _drop, ...edits } = stage.edits
      put(withBase({ ...stage, edits, adds: stage.adds.filter(a => a.tempId !== id), order: stage.order?.filter(x => x !== id) ?? null }))
      return
    }
    put(withBase({ ...stage, removes: [...new Set([...stage.removes, id])] }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, put, live])

  const restore = useCallback((id: string) =>
    put(withBase({ ...stage, removes: stage.removes.filter(x => x !== id) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stage, put, live])

  const move = useCallback((dragId: string, beforeId: string | null) =>
    put(withBase({ ...stage, order: moveWithin(rows, dragId, beforeId) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stage, rows, put, live])

  const bump = useCallback((id: string, dir: 'up' | 'down') => {
    const next = nudge(rows, id, dir)
    if (next) put(withBase({ ...stage, order: next }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, rows, put, live])

  const moveInto = useCallback((id: string, containerId: string) => {
    const next = reparent(rows, id, containerId)
    if (!next) return false
    put(withBase({ ...stage, order: next }))
    return true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, rows, put, live])

  const discard = useCallback(() => put(emptyStage()), [put])

  return {
    stage, rows, dirty: !isEmpty(stage), pending: pendingCount(stage), stale,
    edit, add, remove, restore, move, bump, moveInto, discard,
    isRemoved: (id: string) => stage.removes.includes(id),
    isAdded: (id: string) => stage.adds.some(a => a.tempId === id),
    isEdited: (id: string) => !!stage.edits[id],
  }
}
