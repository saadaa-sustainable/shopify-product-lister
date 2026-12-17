import type { ShopifyClient } from '@/lib/shopify-client'
import { isAbHidden } from '@/lib/ab-copy'

/** Keeps the "Broken Inventory" smart collection (rule: product tag `broken-inventory`) current.
 *  A product is broken when at least half its sizes are sold out but at least one is still in stock —
 *  the same gate as the theme's Broken Sizes page (assets/saw3.js). The nightly job tags/untags
 *  products, then puts the collection in order: goodbye_edition first, best-selling within each group. */

export const BROKEN_TAG = 'broken-inventory'
export const GOODBYE_TAG = 'goodbye_edition'
export const BROKEN_COLLECTION = { id: 'gid://shopify/Collection/501192196342', label: 'Broken Inventory' }
const CATEGORY_TAGS = ['women topwear', 'women bottomwear', 'men topwear', 'men bottomwear']
const TAG_BATCH = 20
const MOVE_BATCH = 250

export interface ScanProduct { id: string; title: string; status: string; tags: string[]; qty: number[] }
type Wait = (ms: number) => Promise<void>
const sleep: Wait = ms => new Promise(r => setTimeout(r, ms))
/** 45 polls x 2 s = up to 90 s for the collection count to catch up (task runs ~26 s, cap 270 s). */
const COUNT_POLLS = 45
const secs = (since: number) => Math.round((Date.now() - since) / 100) / 10
const hasTag = (tags: string[], tag: string) => tags.some(t => t.trim().toLowerCase() === tag)

/** skuCount >= 2 && skuGt0 >= 1 && (skuCount - skuGt0) / skuCount >= 0.5, on active topwear/bottomwear.
 *  Never an A/B copy (ab-hide): one that somehow carries the tag loses it on the next run. */
export function isBroken(p: ScanProduct): boolean {
  if (p.status !== 'ACTIVE' || /^pick any/i.test(p.title.trim()) || isAbHidden(p.tags)) return false
  if (!p.tags.some(t => CATEGORY_TAGS.includes(t.trim().toLowerCase()))) return false
  const n = p.qty.length
  const inStock = p.qty.filter(q => q > 0).length
  return n >= 2 && inStock >= 1 && (n - inStock) / n >= 0.5
}

/** Goodbye-edition products first; the input (best-selling) order is kept inside each group. */
export function orderBroken<T extends { tags: string[] }>(bestSelling: T[]): T[] {
  const goodbye = (p: T) => hasTag(p.tags, GOODBYE_TAG)
  return [...bestSelling.filter(goodbye), ...bestSelling.filter(p => !goodbye(p))]
}

/** collectionReorderProducts moves (applied in sequence) that turn `current` into `desired`. */
export function reorderMoves(current: string[], desired: string[]): { id: string; newPosition: string }[] {
  const arr = [...current]
  const moves: { id: string; newPosition: string }[] = []
  desired.forEach((id, i) => {
    if (arr[i] === id) return
    const from = arr.indexOf(id)
    if (from < 0) return
    arr.splice(from, 1)
    arr.splice(i, 0, id)
    moves.push({ id, newPosition: String(i) })
  })
  return moves
}

async function scan(client: ShopifyClient): Promise<ScanProduct[]> {
  const out: ScanProduct[] = []
  let cursor: string | null = null
  for (;;) {
    // active products to judge, plus anything still tagged (a draft/archived one must lose the tag)
    const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: {
      id: string; title: string; status: string; tags: string[]; variants: { nodes: { inventoryQuantity: number | null }[] } }[] } } =
      await client.graphql(
        `query($a: String) { products(first: 100, after: $a, query: "status:ACTIVE OR tag:'${BROKEN_TAG}'") {
           pageInfo { hasNextPage endCursor }
           nodes { id title status tags variants(first: 60) { nodes { inventoryQuantity } } } } }`, { a: cursor })
    for (const p of d.products.nodes) out.push({ id: p.id, title: p.title, status: p.status, tags: p.tags, qty: p.variants.nodes.map(v => v.inventoryQuantity ?? 0) })
    if (!d.products.pageInfo.hasNextPage) return out
    cursor = d.products.pageInfo.endCursor
  }
}

/** tagsAdd / tagsRemove of one tag (BROKEN_TAG unless given), ~20 aliased mutations a request. Returns userError messages. */
export async function retag(client: ShopifyClient, op: 'tagsAdd' | 'tagsRemove', ids: string[], tag: string = BROKEN_TAG): Promise<string[]> {
  const errors: string[] = []
  for (let i = 0; i < ids.length; i += TAG_BATCH) {
    const chunk = ids.slice(i, i + TAG_BATCH)
    const body = chunk.map((id, j) => `m${j}: ${op}(id: ${JSON.stringify(id)}, tags: [${JSON.stringify(tag)}]) { userErrors { message } }`).join('\n')
    const d = await client.graphql<Record<string, { userErrors: { message: string }[] } | null>>(`mutation {\n${body}\n}`)
    chunk.forEach((id, j) => { for (const e of d[`m${j}`]?.userErrors ?? []) errors.push(`${op} ${id}: ${e.message}`) })
  }
  return errors
}

async function collectionIds(client: ShopifyClient, sortKey: 'BEST_SELLING' | 'MANUAL'): Promise<{ id: string; tags: string[] }[]> {
  const out: { id: string; tags: string[] }[] = []
  let cursor: string | null = null
  for (;;) {
    const d: { collection: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: { id: string; tags: string[] }[] } } | null } =
      await client.graphql(
        `query($id: ID!, $a: String) { collection(id: $id) { products(first: 250, after: $a, sortKey: ${sortKey}) {
           pageInfo { hasNextPage endCursor } nodes { id tags } } } }`, { id: BROKEN_COLLECTION.id, a: cursor })
    if (!d.collection) throw new Error(`Collection ${BROKEN_COLLECTION.id} not found`)
    out.push(...d.collection.products.nodes)
    if (!d.collection.products.pageInfo.hasNextPage) return out
    cursor = d.collection.products.pageInfo.endCursor
  }
}

async function productsCount(client: ShopifyClient): Promise<number> {
  const d = await client.graphql<{ collection: { productsCount: { count: number } } | null }>(
    `query($id: ID!) { collection(id: $id) { productsCount { count } } }`, { id: BROKEN_COLLECTION.id })
  return d.collection?.productsCount.count ?? -1
}

/** Re-sorts the collection once Shopify has caught up with the tag changes. Never throws on a slow
 *  smart-collection rebuild: it reports why the reorder was skipped instead. */
async function resort(client: ShopifyClient, expected: number, wait: Wait): Promise<{ reordered: boolean; skipped?: string; errors: string[] }> {
  let count = await productsCount(client)
  // Shopify can take well over 20 s to refresh a smart collection after tag edits (06 Oct: 140 vs 142 at 20 s).
  for (let i = 0; i < COUNT_POLLS && count !== expected; i++) { await wait(2000); count = await productsCount(client) }
  if (count !== expected) return { reordered: false, skipped: `collection has ${count} products, expected ${expected} — order left for tomorrow`, errors: [] }

  const desired = orderBroken(await collectionIds(client, 'BEST_SELLING')).map(p => p.id)
  const current = (await collectionIds(client, 'MANUAL')).map(p => p.id)
  const moves = reorderMoves(current, desired)
  if (!moves.length) return { reordered: false, errors: [] }
  const errors: string[] = []
  for (let i = 0; i < moves.length; i += MOVE_BATCH) {
    const d = await client.graphql<{ collectionReorderProducts: { job: { id: string; done: boolean } | null; userErrors: { message: string }[] } }>(
      `mutation($id: ID!, $moves: [MoveInput!]!) { collectionReorderProducts(id: $id, moves: $moves) { job { id done } userErrors { message } } }`,
      { id: BROKEN_COLLECTION.id, moves: moves.slice(i, i + MOVE_BATCH) })
    errors.push(...d.collectionReorderProducts.userErrors.map(e => `reorder: ${e.message}`))
    // the moves are positional, so let one batch land before sending the next
    const job = d.collectionReorderProducts.job
    if (job && !job.done && i + MOVE_BATCH < moves.length) {
      for (let t = 0; t < 10; t++) {
        await wait(1000)
        const j = await client.graphql<{ job: { done: boolean } | null }>(`query($id: ID!) { job(id: $id) { done } }`, { id: job.id })
        if (j.job?.done) break
      }
    }
  }
  return { reordered: errors.length === 0, errors }
}

export interface BrokenSyncResult {
  ok: boolean; broken: number; goodbyeFirst: number; before: number
  added: string[]; removed: string[]; reordered: boolean; reorderSkipped?: string; errors?: string[]; seconds: number
}

/** preview: compute only. publish: retag, then re-sort the collection. */
export async function syncBrokenInventory(client: ShopifyClient, opts: { publish: boolean; wait?: Wait }): Promise<BrokenSyncResult> {
  const started = Date.now()
  const products = await scan(client)
  const broken = products.filter(isBroken)
  const brokenIds = new Set(broken.map(p => p.id))
  const tagged = products.filter(p => hasTag(p.tags, BROKEN_TAG))
  const toAdd = broken.filter(p => !hasTag(p.tags, BROKEN_TAG))
  const toRemove = tagged.filter(p => !brokenIds.has(p.id))
  const base = {
    broken: broken.length,
    goodbyeFirst: broken.filter(p => hasTag(p.tags, GOODBYE_TAG)).length,
    before: tagged.length,
    added: toAdd.map(p => p.title),
    removed: toRemove.map(p => p.title),
  }
  if (!opts.publish) return { ok: true, ...base, reordered: false, seconds: secs(started) }

  const errors = [
    ...await retag(client, 'tagsAdd', toAdd.map(p => p.id)),
    ...await retag(client, 'tagsRemove', toRemove.map(p => p.id)),
  ]
  const sort = await resort(client, broken.length, opts.wait ?? sleep)
  errors.push(...sort.errors)
  return {
    ok: errors.length === 0, ...base, reordered: sort.reordered,
    ...(sort.skipped ? { reorderSkipped: sort.skipped } : {}),
    ...(errors.length ? { errors } : {}),
    seconds: secs(started),
  }
}
