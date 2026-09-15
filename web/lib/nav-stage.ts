import { moveSpanInOrder, type NavKind, type NavRow } from '@/lib/nav-entries'

/**
 * Everything the drawer editor has changed but not yet written to the theme.
 *
 * One staged model covers the whole menu — content, structure and order — so a single Push
 * applies it all and a single Discard drops it all. Previously content staged locally while
 * structure wrote straight through, which made a delete impossible to undo and an add mean
 * two different things depending on which button you pressed.
 */

export interface BlockPatch {
  title?: string
  url?: string
  badge?: string
  imageRef?: string
  content?: string
  openByDefault?: boolean
  /** Hidden in the theme editor: still in the file, never rendered. */
  disabled?: boolean
  badgeBg?: string
  badgeFg?: string
}

export interface StagedAdd {
  tempId: string
  kind: NavKind
  title: string
  url?: string
  badge?: string
  imageRef?: string
  content?: string
  /** Block this is appended inside; undefined means top level. */
  parentId?: string
}

export interface NavStage {
  edits: Record<string, BlockPatch>
  adds: StagedAdd[]
  removes: string[]
  /** Full desired order of ids (live ids and temp ids). Null means untouched. */
  order: string[] | null
  /** Which user and theme this was staged against, so someone else's work is never adopted. */
  owner?: string
  theme?: string
  /** The live ids present when staging began — a hint that the menu has moved on. */
  baseIds?: string[]
}

export const emptyStage = (): NavStage => ({ edits: {}, adds: [], removes: [], order: null })

export const isEmpty = (s: NavStage): boolean =>
  Object.keys(s.edits).length === 0 && s.adds.length === 0 && s.removes.length === 0 && s.order === null

export const pendingCount = (s: NavStage): number =>
  Object.keys(s.edits).length + s.adds.length + s.removes.length + (s.order ? 1 : 0)

const TEMP = 'staged:'
export const isTemp = (id: string) => id.startsWith(TEMP)
export const newTempId = () => `${TEMP}${Math.random().toString(36).slice(2, 9)}`

/** Depth a kind sits at, given whether a sub accordion is currently open. */
const depthOf = (kind: NavKind, inSub: boolean): 0 | 1 | 2 =>
  kind === 'category_parent' || kind === 'secondary_link' || kind === 'text_accordion' ? 0
    : kind === 'category_item' ? (inSub ? 2 : 1)
      : 1

/** Recomputes depth and span down the list — the only honest way to read nesting from a flat order. */
export function reindex(rows: NavRow[]): NavRow[] {
  let inSub = false
  const withDepth = rows.map((r, index) => {
    if (r.kind === 'category_parent' || r.kind === 'secondary_link' || r.kind === 'text_accordion') inSub = false
    else if (r.kind === 'category_sub') inSub = true
    else if (r.kind === 'category_direct_link') inSub = false
    const depth = depthOf(r.kind, r.kind === 'category_sub' ? false : inSub)
    return { ...r, index, depth: r.kind === 'category_sub' ? (1 as const) : depth }
  })
  return withDepth.map((r, i) => {
    let span = 1
    for (let j = i + 1; j < withDepth.length; j++) {
      if (withDepth[j].depth <= r.depth) break
      span++
    }
    return { ...r, span }
  })
}

/** The rows the drawer would render if the stage were pushed right now. */
export function stagedRows(live: NavRow[], stage: NavStage): NavRow[] {
  // Spans are recomputed rather than trusted: the caller's copy may be stale, and a wrong
  // span would take the wrong rows with it on a remove or a move.
  const source = reindex(live)
  const spanOf = new Map(source.map(r => [r.id, r.span]))
  const byId = new Map(source.map(r => [r.id, r]))

  for (const a of stage.adds) {
    byId.set(a.tempId, {
      id: a.tempId, kind: a.kind, title: a.title, depth: 1, index: 0, span: 1,
      url: a.url ?? '', badge: a.badge ?? '', imageRef: a.imageRef ?? '',
      content: a.content ?? '', openByDefault: false,
      disabled: false, badgeBg: '#06c167', badgeFg: '#ffffff',
    })
  }

  // Start from the staged order when there is one, else the live order. Either way a new block
  // that is not yet placed goes in as the last child of its parent — with the order branch this
  // used to append it to the end of the whole menu, so an item added inside All Tops showed up
  // under the last accordion instead.
  let ids: string[] = stage.order ? stage.order.filter(id => byId.has(id)) : source.map(r => r.id)
  for (const id of byId.keys()) if (!ids.includes(id)) ids.push(id)

  // Every staged add must sit inside the container it was added to. A drag made while an add was
  // still mis-placed wrote that wrong spot into the staged order, so an add already present in the
  // order is checked too and moved back under its parent when it has strayed.
  for (const a of stage.adds) {
    if (!a.parentId || !byId.has(a.parentId)) continue
    // Measure the parent with this add taken out, so a stray add cannot inflate the span it is
    // being checked against.
    const without = ids.filter(x => x !== a.tempId)
    const parent = reindex(without.map(x => byId.get(x)!)).find(r => r.id === a.parentId)
    if (!parent) continue
    const pAt = without.indexOf(a.parentId)
    const here = ids.indexOf(a.tempId)
    // Inside means somewhere after the parent and before the end of what it owns.
    const inside = here > ids.indexOf(a.parentId) && here <= ids.indexOf(a.parentId) + parent.span
    if (inside) continue
    without.splice(pAt + parent.span, 0, a.tempId)
    ids = without
  }

  const gone = new Set<string>()
  for (const id of stage.removes) {
    const at = ids.indexOf(id)
    if (at === -1) continue
    for (const g of ids.slice(at, at + (spanOf.get(id) ?? 1))) gone.add(g)
  }

  const rows = ids
    .filter(id => !gone.has(id))
    .map(id => byId.get(id)!)
    .filter(Boolean)
    .map(r => {
      const e = stage.edits[r.id]
      if (!e) return r
      const patched = { ...r }
      if (e.title !== undefined) patched.title = e.title
      if (e.url !== undefined) patched.url = e.url
      if (e.badge !== undefined) patched.badge = e.badge
      if (e.imageRef !== undefined) patched.imageRef = e.imageRef
      if (e.content !== undefined) patched.content = e.content
      if (e.openByDefault !== undefined) patched.openByDefault = e.openByDefault
      if (e.disabled !== undefined) patched.disabled = e.disabled
      if (e.badgeBg !== undefined) patched.badgeBg = e.badgeBg
      if (e.badgeFg !== undefined) patched.badgeFg = e.badgeFg
      return patched
    })

  return reindex(rows)
}

/** The parent accordion a row belongs to — the boundary a drag must never cross silently. */
export function parentOf(rows: NavRow[], id: string): string | null {
  const at = rows.findIndex(r => r.id === id)
  if (at === -1) return null
  for (let i = at; i >= 0; i--) {
    if (rows[i].kind === 'category_parent') return rows[i].id
    if (i !== at && rows[i].depth === 0) return null
  }
  return null
}

/** The sub accordion a row sits inside, for items. */
export function subOf(rows: NavRow[], id: string): string | null {
  const at = rows.findIndex(r => r.id === id)
  if (at === -1) return null
  for (let i = at - 1; i >= 0; i--) {
    if (rows[i].depth === 0) return null
    if (rows[i].kind === 'category_sub') return rows[i].id
  }
  return null
}

/**
 * Whether a drag from one row to another is allowed. Same depth is not enough: two subs under
 * different parents are both depth 1, so allowing that silently re-parented the sub and every
 * row nested under it.
 */
export function canDrop(rows: NavRow[], dragId: string, targetId: string): boolean {
  if (dragId === targetId) return false
  const a = rows.find(r => r.id === dragId)
  const b = rows.find(r => r.id === targetId)
  if (!a || !b || a.depth !== b.depth) return false
  if (a.depth === 0) return true
  if (parentOf(rows, dragId) !== parentOf(rows, targetId)) return false
  if (a.depth === 2 && subOf(rows, dragId) !== subOf(rows, targetId)) return false
  return true
}

/** Reorders within the staged order, carrying whatever the dragged row owns. */
export function moveWithin(rows: NavRow[], dragId: string, beforeId: string | null): string[] {
  const order = rows.map(r => r.id)
  const from = order.indexOf(dragId)
  if (from === -1) return order
  const span = rows[from].span
  const to = beforeId === null ? order.length : order.indexOf(beforeId)
  if (to === -1) return order
  return moveSpanInOrder(order, from, span, to)
}

/** Moves a row one place among its true siblings — the keyboard and phone alternative to dragging. */
export function nudge(rows: NavRow[], id: string, dir: 'up' | 'down'): string[] | null {
  const at = rows.findIndex(r => r.id === id)
  if (at === -1) return null
  const me = rows[at]
  const step = dir === 'up' ? -1 : 1
  let sibling: NavRow | undefined
  for (let i = at + step; i >= 0 && i < rows.length; i += step) {
    if (rows[i].depth < me.depth) break
    if (rows[i].depth === me.depth) {
      if (!canDrop(rows, id, rows[i].id)) break
      sibling = rows[i]
      break
    }
  }
  if (!sibling) return null
  const order = rows.map(r => r.id)
  const to = dir === 'up'
    ? order.indexOf(sibling.id)
    : order.indexOf(sibling.id) + sibling.span
  return moveSpanInOrder(order, at, me.span, to)
}

/** Deliberate re-parenting: appends the row, with everything it owns, inside a new container. */
export function reparent(rows: NavRow[], id: string, containerId: string): string[] | null {
  const at = rows.findIndex(r => r.id === id)
  const cAt = rows.findIndex(r => r.id === containerId)
  if (at === -1 || cAt === -1 || id === containerId) return null
  // Refuse to drop a container inside itself.
  if (cAt > at && cAt < at + rows[at].span) return null
  const order = rows.map(r => r.id)
  return moveSpanInOrder(order, at, rows[at].span, cAt + rows[cAt].span)
}

/** Rows matching a search, plus the ancestors needed to keep them readable in a tree. */
export function filterRows(rows: NavRow[], query: string): NavRow[] {
  const q = query.trim().toLowerCase()
  if (!q) return rows
  const keep = new Set<string>()
  rows.forEach((r, i) => {
    if (!(`${r.title} ${r.url} ${r.badge}`.toLowerCase().includes(q))) return
    keep.add(r.id)
    // Walk back to the nearest shallower rows so the match keeps its context.
    let depth = r.depth
    for (let j = i - 1; j >= 0 && depth > 0; j--) {
      if (rows[j].depth < depth) { keep.add(rows[j].id); depth = rows[j].depth }
    }
  })
  return rows.filter(r => keep.has(r.id))
}
