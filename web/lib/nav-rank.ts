/**
 * "Sort by best sellers + stock" — reorders the category_item rows inside every sub-list of the
 * mobile-app-nav drawer (SHOP WOMEN › All Bottoms, All Tops, … / SHOP MEN › …).
 *
 * Score per linked collection, within its own sub-list:
 *     0.7 × (30-day units sold ÷ best in that sub-list) + 0.3 × (units in stock ÷ highest in that sub-list)
 * Sort key is [stock > 0, score] descending. Then, among VISIBLE rows (owner rule 2026-10-02):
 *     order = [top 2 by score] + [rows badged "new", by score] + [the rest by score] + [hidden rows]
 * The top 2 get the "Best Seller" badge only when the list has 3+ visible rows and the row has
 * 30-day sales — the guard decides the badge, never the order. Every other rankable row badged
 * "Best Seller" has its badge_text cleared (colours left alone).
 * Non-collection links and "Shop All …" catch-alls keep their slot; ranked rows fill the rest.
 *
 * Collections whose ACTIVE products all sit at 0 stock are HIDDEN: block `disabled: true`, the
 * theme editor's eye toggle — reversible, nothing deleted. Every row this tool hid is recorded in
 * the shop metafield custom.nav_rank_hidden (HiddenEntry[], shared with nav_rank.py), so the Lister
 * can show it with its reason and a later run UN-hides it once stock is back. A row someone hid
 * by hand is never in that record, so it is never un-hidden. Rows listed in custom.nav_rank_keep
 * ("Never auto-hide") are never hidden — still ranked, so at 0 stock they sort after stocked rows.
 *
 * MIRROR of scripts/nav_rank.py in the theme repo (Shopify Main Theme Pull) — that script is the
 * source of truth for scoring, hiding and badges; keep the two in step. Un-hide tracking is
 * Lister-only.
 */

import type { ShopifyClient } from '@/lib/shopify-client'
import type { NavSection } from '@/lib/nav-entries'
import { salesLast30d } from '@/lib/sales-30d'

export const W_SALES = 0.7
export const W_STOCK = 0.3
const HIDDEN_NS = 'custom'
const HIDDEN_KEY = 'nav_rank_hidden'

/** Per collection handle; null = the collection does not exist (row keeps its slot). */
export interface CollectionStat { sold30: number; stock: number; /** ACTIVE products counted. */ products: number }

/** One row of custom.nav_rank_hidden — the same shape nav_rank.py writes. */
export interface HiddenEntry {
  blockId: string
  title: string
  handle: string
  /** "SHOP WOMEN › All Bottoms" */
  sub: string
  reason: string
  products: number
  hiddenAt: string
}

/** One row of custom.nav_rank_keep — "Never auto-hide this link". */
export interface KeepEntry { blockId: string; title: string; keptAt: string; by: string }

export const hideReason = (products: number) => `All ${products} active products at 0 stock`

export const BEST_SELLER = { badge_text: 'Best Seller', badge_bg: '#ffee03', badge_text_color: '#1c1c1c' }
export type NavStats = Record<string, CollectionStat | null>

export interface RankItem {
  id: string
  title: string
  handle: string | null
  sold30: number | null
  stock: number | null
  products: number | null
  /** 1-based position before ranking. */
  was: number
  /** Kept its slot: not a collection link, unknown collection, or a "Shop All …" catch-all. */
  fixed: boolean
  /** Badge text after this run. */
  badge: string
  /** 'add' = becomes Best Seller, 'remove' = Best Seller cleared. */
  badgeChange: 'add' | 'remove' | null
  /** Hidden in the theme after this run (already hidden, or hidden now). */
  disabled: boolean
  willHide: boolean
  willUnhide: boolean
  /** In custom.nav_rank_keep — never auto-hidden. */
  kept: boolean
}

export interface RankList {
  id: string
  label: string
  /** Order changed, or something is hidden / un-hidden. */
  moved: boolean
  items: RankItem[]
  hide: string[]
  unhide: string[]
}

export interface RankResult {
  order: string[]
  lists: RankList[]
  changed: number
  hide: string[]
  unhide: string[]
  /** Block ids that become Best Seller / lose it. */
  bestAdd: string[]
  bestRemove: string[]
  /** What custom.nav_rank_hidden should hold after this run. */
  tracked: HiddenEntry[]
}

type Block = { type?: string; settings?: Record<string, unknown>; disabled?: boolean }
type Settings = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const blockOf = (section: NavSection, id: string) => section.blocks[id] as Block | undefined
const settingsOf = (section: NavSection, id: string): Settings => blockOf(section, id)?.settings ?? {}

/** Same regex as nav_rank.py's handle_of. Not parseNavUrl: that reads a bare word as a collection. */
export function rankHandle(url: string): string | null {
  const m = /collections\/([^/?#"]+)/.exec(url ?? '')
  return m ? m[1] : null
}

const isShopAll = (s: Settings) => str(s.title).trim().toLowerCase().startsWith('shop all')

/** category_item positions grouped under the category_sub that opens them (nav_rank.py's spans). */
type Span = { sub: string; parent: string; idx: number[] }
function spans(section: NavSection): Span[] {
  const out: Span[] = []
  let cur: Span | null = null
  let parent = ''
  section.block_order.forEach((id, i) => {
    const t = section.blocks[id]?.type
    if (t === 'category_sub') { cur = { sub: id, parent, idx: [] }; out.push(cur) }
    else if (t === 'category_item' && cur) cur.idx.push(i)
    else if (t === 'category_parent') { cur = null; parent = str(settingsOf(section, id).title) }
  })
  // A sub with fewer than two items has nothing to sort.
  return out.filter(s => s.idx.length >= 2)
}

/** Collection handles that need stats — what collectNavStats fetches. */
export function rankHandles(section: NavSection): string[] {
  const set = new Set<string>()
  for (const sp of spans(section)) {
    for (const i of sp.idx) {
      const s = settingsOf(section, section.block_order[i])
      const h = rankHandle(str(s.url))
      if (h && !isShopAll(s)) set.add(h)
    }
  }
  return [...set]
}

/**
 * Pure: the ranked block_order, which blocks to hide / un-hide, and a per-sub-list report.
 * `tracked` = what custom.nav_rank_hidden holds now (rows this tool hid earlier). Does not mutate.
 */
export function rankNav(
  section: NavSection, stats: NavStats,
  opts: { tracked?: HiddenEntry[]; keep?: string[]; now?: string } = {},
): RankResult {
  const order = section.block_order.slice()
  const now = opts.now ?? new Date().toISOString()
  const tracked = new Set((opts.tracked ?? []).map(e => e.blockId))
  const newEntries: HiddenEntry[] = []
  const isOff = (id: string) => !!blockOf(section, id)?.disabled
  const keep = new Set(opts.keep ?? [])
  const lists: RankList[] = []
  const allHide: string[] = []
  const allUnhide: string[] = []
  const bestAdd: string[] = []
  const bestRemove: string[] = []
  const badgeOf = (id: string) => str(settingsOf(section, id).badge_text).trim()
  let changed = 0

  for (const sp of spans(section)) {
    const items = sp.idx.map(i => section.block_order[i])
    const stat = new Map<string, CollectionStat | null>()
    for (const id of items) {
      const s = settingsOf(section, id)
      const h = rankHandle(str(s.url))
      stat.set(id, isShopAll(s) || !h ? null : stats[h] ?? null)
    }

    // Every product at 0 stock → hide. Back in stock and hidden by THIS tool → un-hide.
    const hide = items.filter(id => { const s = stat.get(id); return !!s && s.stock <= 0 && !isOff(id) && !keep.has(id) })
    const unhide = items.filter(id => { const s = stat.get(id); return !!s && s.stock > 0 && isOff(id) && tracked.has(id) })

    const ranked = items.filter(id => stat.get(id))
    // Python's `max(xs or [1]) or 1` — net sales can go negative on returns, so no 0 floor.
    const top = (f: (s: CollectionStat) => number) => (ranked.length ? Math.max(...ranked.map(id => f(stat.get(id)!))) : 1) || 1
    const mu = top(s => s.sold30)
    const ms = top(s => s.stock)
    const score = (id: string) => {
      const s = stat.get(id)!
      return W_SALES * s.sold30 / mu + W_STOCK * s.stock / ms
    }
    // Key [stock > 0, score] descending; Array.sort is stable, so ties keep their order like Python's.
    const byScore = (a: string, b: string) => {
      const sa = stat.get(a)!.stock > 0 ? 1 : 0
      const sb = stat.get(b)!.stock > 0 ? 1 : 0
      return sb - sa || score(b) - score(a)
    }
    ranked.sort(byScore)
    const offAfter = (id: string) => hide.includes(id) || (isOff(id) && !unhide.includes(id))
    const vis = ranked.filter(id => !offAfter(id))
    const top2 = vis.slice(0, 2)
    const rest = vis.slice(2)
    const isNew = (id: string) => badgeOf(id).toLowerCase() === 'new'
    const sorted = [...top2, ...rest.filter(isNew), ...rest.filter(id => !isNew(id)), ...ranked.filter(offAfter)]

    // Badge guard: 3+ visible rows, and real sales. It picks badges, never order.
    const best = vis.length >= 3 ? top2.filter(id => stat.get(id)!.sold30 > 0) : []
    const add = best.filter(id => badgeOf(id).toLowerCase() !== 'best seller')
    const remove = ranked.filter(id => !best.includes(id) && badgeOf(id).toLowerCase() === 'best seller')
    bestAdd.push(...add)
    bestRemove.push(...remove)

    let k = 0
    const out = items.map(id => (stat.get(id) ? sorted[k++] : id))
    out.forEach((id, j) => { order[sp.idx[j]] = id })
    const moved = out.some((id, j) => id !== items[j]) || hide.length + unhide.length + add.length + remove.length > 0
    if (moved) changed++
    allHide.push(...hide)
    allUnhide.push(...unhide)

    const sub = settingsOf(section, sp.sub)
    const label = str(sub.title) || str(sub.label) || sp.sub
    for (const id of hide) {
      const s = stat.get(id)!
      newEntries.push({
        blockId: id, title: str(settingsOf(section, id).title) || id, handle: rankHandle(str(settingsOf(section, id).url)) ?? '',
        sub: sp.parent ? `${sp.parent} › ${label}` : label, reason: hideReason(s.products), products: s.products, hiddenAt: now,
      })
    }
    lists.push({
      id: sp.sub,
      label,
      moved,
      hide,
      unhide,
      items: out.map(id => {
        const s = settingsOf(section, id)
        const st = stat.get(id) ?? null
        const willHide = hide.includes(id)
        const willUnhide = unhide.includes(id)
        return {
          id,
          title: str(s.title) || str(s.label) || str(s.text) || id,
          handle: rankHandle(str(s.url)),
          sold30: st ? st.sold30 : null,
          stock: st ? st.stock : null,
          products: st ? st.products : null,
          was: items.indexOf(id) + 1,
          fixed: !st,
          badge: add.includes(id) ? BEST_SELLER.badge_text : remove.includes(id) ? '' : badgeOf(id),
          badgeChange: add.includes(id) ? 'add' as const : remove.includes(id) ? 'remove' as const : null,
          disabled: willHide || (isOff(id) && !willUnhide),
          willHide,
          willUnhide,
          kept: keep.has(id),
        }
      }),
    })
  }

  // Keep tracking only what is still hidden and still exists; a row someone un-hid by hand drops out.
  const kept = (opts.tracked ?? []).filter(e => isOff(e.blockId) && !allUnhide.includes(e.blockId) && !allHide.includes(e.blockId))
  return { order, lists, changed, hide: allHide, unhide: allUnhide, bestAdd, bestRemove, tracked: [...kept, ...newEntries] }
}

/** Writes a rankNav result into the section: new order, hide / un-hide flags, Best Seller badges. */
export function applyRank(section: NavSection, r: RankResult): void {
  section.block_order = r.order.slice()
  for (const id of r.hide) { const b = blockOf(section, id); if (b) b.disabled = true }
  for (const id of r.unhide) { const b = blockOf(section, id); if (b) delete b.disabled }
  for (const id of r.bestAdd) { const b = blockOf(section, id); if (b) b.settings = { ...b.settings, ...BEST_SELLER } }
  for (const id of r.bestRemove) { const b = blockOf(section, id); if (b) b.settings = { ...b.settings, badge_text: '' } }
}

/** Units sold (30d) and units in stock over a collection's ACTIVE products. null = no such collection. */
async function collectionStat(client: ShopifyClient, handle: string, sold: Map<string, number>): Promise<CollectionStat | null> {
  let sold30 = 0
  let stock = 0
  let products = 0
  let after: string | null = null
  for (;;) {
    const d: { collectionByHandle: { products: {
      pageInfo: { hasNextPage: boolean; endCursor: string }
      nodes: { id: string; status: string; totalInventory: number | null }[]
    } } | null } = await client.graphql(
      `query($h: String!, $a: String) { collectionByHandle(handle: $h) { products(first: 250, after: $a) {
         pageInfo { hasNextPage endCursor } nodes { id status totalInventory } } } }`, { h: handle, a: after })
    const c = d.collectionByHandle
    if (!c) return null
    for (const p of c.products.nodes) {
      if (p.status !== 'ACTIVE') continue
      products++
      sold30 += sold.get(p.id.split('/').pop() ?? '') ?? 0
      stock += Math.max(0, p.totalInventory ?? 0)
    }
    if (!c.products.pageInfo.hasNextPage) return { sold30, stock, products }
    after = c.products.pageInfo.endCursor
  }
}

/** I/O: the sales map once, then every ranked collection — five at a time to stay under the throttle. */
export async function collectNavStats(client: ShopifyClient, section: NavSection): Promise<NavStats> {
  const sold = await salesLast30d(client)
  const handles = rankHandles(section)
  const out: NavStats = {}
  for (let i = 0; i < handles.length; i += 5) {
    await Promise.all(handles.slice(i, i + 5).map(async h => { out[h] = await collectionStat(client, h, sold) }))
  }
  return out
}

/** Tolerant parse of custom.nav_rank_hidden; anything without a blockId is dropped. */
export function parseHidden(raw: string | null | undefined): HiddenEntry[] {
  let v: unknown
  try { v = raw ? JSON.parse(raw) : [] } catch { return [] }
  if (!Array.isArray(v)) return []
  return v.flatMap(x => {
    const e = (x ?? {}) as Partial<HiddenEntry>
    if (typeof e.blockId !== 'string' || !e.blockId) return []
    return [{
      blockId: e.blockId, title: str(e.title), handle: str(e.handle), sub: str(e.sub), reason: str(e.reason),
      products: Number(e.products) || 0, hiddenAt: str(e.hiddenAt),
    }]
  })
}

/** Rows this tool (or nav_rank.py) hid for stock — shop metafield custom.nav_rank_hidden. */
export async function readRankHidden(client: ShopifyClient): Promise<{ shopId: string; entries: HiddenEntry[] }> {
  const d = await client.graphql<{ shop: { id: string; mf: { value: string } | null } }>(
    `{ shop { id mf: metafield(namespace: "${HIDDEN_NS}", key: "${HIDDEN_KEY}") { value } } }`)
  return { shopId: d.shop.id, entries: parseHidden(d.shop.mf?.value) }
}

const KEEP_KEY = 'nav_rank_keep'

export function parseKeep(raw: string | null | undefined): KeepEntry[] {
  let v: unknown
  try { v = raw ? JSON.parse(raw) : [] } catch { return [] }
  if (!Array.isArray(v)) return []
  return v.flatMap(x => {
    const e = (x ?? {}) as Partial<KeepEntry>
    if (typeof e.blockId !== 'string' || !e.blockId) return []
    return [{ blockId: e.blockId, title: str(e.title), keptAt: str(e.keptAt), by: str(e.by) }]
  })
}

/** "Never auto-hide" rows — shop metafield custom.nav_rank_keep, shared with nav_rank.py. */
export async function readRankKeep(client: ShopifyClient): Promise<{ shopId: string; entries: KeepEntry[] }> {
  const d = await client.graphql<{ shop: { id: string; mf: { value: string } | null } }>(
    `{ shop { id mf: metafield(namespace: "${HIDDEN_NS}", key: "${KEEP_KEY}") { value } } }`)
  return { shopId: d.shop.id, entries: parseKeep(d.shop.mf?.value) }
}

export async function writeRankKeep(client: ShopifyClient, shopId: string, entries: KeepEntry[]): Promise<void> {
  await setShopJson(client, shopId, KEEP_KEY, entries)
}

async function setShopJson(client: ShopifyClient, shopId: string, key: string, value: unknown): Promise<void> {
  const d = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: shopId, namespace: HIDDEN_NS, key, type: 'json', value: JSON.stringify(value) }] })
  const errs = d.metafieldsSet?.userErrors ?? []
  if (errs.length) throw new Error(errs.map(e => e.message).join('; '))
}

/** Only the rank write actions call this. */
export async function writeRankHidden(client: ShopifyClient, shopId: string, entries: HiddenEntry[]): Promise<void> {
  await setShopJson(client, shopId, HIDDEN_KEY, entries)
}
