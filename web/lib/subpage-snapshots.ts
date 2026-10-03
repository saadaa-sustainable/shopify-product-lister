/**
 * Nightly product snapshots for the Shop All gender sub-pages (Shirts, T-Shirts, …).
 *
 * Each sub-page is a theme template `templates/collection.shop-sub-<cat>.json` whose saw3 section
 * names a combined all-gender collection (`source_collection`) plus the two gender collections it
 * serves (`ff_men_collection` / `ff_women_collection`). The page paints from a static file,
 * `assets/saw3-catalog-<source_collection>.json`, and ranks categories and colours with
 *     score = 0.7 × u30 / max u30 + 0.3 × stock / max stock
 * where u30 is the 30-day units sold baked into each node. Those units freeze when the file is
 * built, so the files are rebuilt here every night — otherwise the order goes stale.
 *
 * PORT of scripts/saw3_catalog.py <handle> --units (theme repo, Shopify Main Theme Pull): same
 * Storefront query, same trimming, same compact variantData, same u30. The engine
 * (assets/saw3.js, normalize / sortCategories) reads the raw nodes unchanged. One cosmetic
 * difference: Python writes u30 as a float (`3.0`), JSON.stringify writes `3` — same number.
 *
 * The before/after preview mirrors the engine's SCORE_SORT ranking but skips its stock gates and
 * its title-derived category fallback, so it can differ from the live page at the edges.
 */

import type { ShopifyClient } from '@/lib/shopify-client'
import { salesLast30d } from '@/lib/sales-30d'
import { mainTheme, readThemeFiles, type Theme } from '@/lib/theme-file'

const STOREFRONT_API = 'https://saadaa-design.myshopify.com/api/2025-10/graphql.json'
/** Public token — the theme ships it in its own source. */
const STOREFRONT_TOKEN = process.env.SHOPIFY_STOREFRONT_TOKEN || '388bd37219d8ab7daee1c58a23c03cc8'
const PAGE_SIZE = 100
const MAX = 400
// ponytail: readThemeFiles asks for first: 20, so a 21st sub-page template would be dropped. 7 planned.
const TEMPLATE_GLOB = 'templates/collection.shop-sub-*.json'
export const W_SALES = 0.7
export const W_STOCK = 0.3
const TOP_COLOURS = 4
/** Refuse a rebuild that loses more than this share of the current products. */
const MAX_DROP = 0.5

export const snapshotFile = (handle: string) => `assets/saw3-catalog-${handle}.json`

export interface SubPage {
  template: string
  title: string
  /** Combined all-gender collection — also names the snapshot file. */
  source: string
  men: string
  women: string
}

/** A snapshot node, as far as the ranking reads it. Everything else rides along untouched. */
export interface SnapNode {
  id: string
  title: string
  handle: string
  tags?: string[]
  productType?: string
  totalInventory?: number | null
  catName?: { value: string | null }
  u30?: number
  [k: string]: unknown
}

export interface Snapshot { t: number; format?: number; nodes: SnapNode[] }

// ── Discovery ────────────────────────────────────────────────────────────────────────────────

/** A template's saw3 section settings → the sub-page, or null when it carries none. Template JSON
 *  opens with comments — Shopify's "auto-generated" banner, then often a change log — which
 *  JSON.parse rejects. */
export function parseSubPage(filename: string, raw: string): SubPage | null {
  let doc: { sections?: Record<string, { disabled?: boolean; settings?: Record<string, unknown> }> }
  try { doc = JSON.parse(raw.replace(/^(\s*\/\*[\s\S]*?\*\/)+/, '')) } catch { return null }
  for (const s of Object.values(doc.sections ?? {})) {
    const st = s.settings ?? {}
    const source = String(st.source_collection ?? '').trim()
    if (s.disabled || !source) continue
    return {
      template: filename,
      title: String(st.popup_title ?? '').trim() || source,
      source,
      men: String(st.ff_men_collection ?? '').trim(),
      women: String(st.ff_women_collection ?? '').trim(),
    }
  }
  return null
}

/** Every shop-sub template on the theme, one entry per snapshot (two templates on one source
 *  collection share the file, so it is built once). */
export async function discoverSubPages(client: ShopifyClient, themeId: string): Promise<SubPage[]> {
  const files = await readThemeFiles(client, themeId, [TEMPLATE_GLOB])
  const bySource = new Map<string, SubPage>()
  for (const [name, body] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    const p = parseSubPage(name, body)
    if (p && !bySource.has(p.source)) bySource.set(p.source, p)
  }
  return [...bySource.values()]
}

/** The snapshots now on the theme, by source handle. Missing or unreadable → absent. */
export async function readSnapshots(client: ShopifyClient, themeId: string, pages: SubPage[]): Promise<Map<string, Snapshot>> {
  const files = await readThemeFiles(client, themeId, pages.map(p => snapshotFile(p.source)))
  const out = new Map<string, Snapshot>()
  for (const p of pages) {
    const body = files.get(snapshotFile(p.source))
    if (!body) continue
    try {
      const s = JSON.parse(body) as Snapshot
      if (Array.isArray(s.nodes)) out.set(p.source, s)
    } catch { /* corrupt file — treated as no snapshot, the rebuild replaces it */ }
  }
  return out
}

// ── Build ────────────────────────────────────────────────────────────────────────────────────

/** The engine's own query (saw3_catalog.py q()). Field order matters: it is the node key order. */
const query = (handle: string, after: string | null) =>
  `{ collection(handle: ${JSON.stringify(handle)}) { products(first: ${PAGE_SIZE}${after ? `, after: ${JSON.stringify(after)}` : ''}, sortKey: BEST_SELLING) { pageInfo { hasNextPage endCursor } edges { node {` +
  ' id title handle onlineStoreUrl totalInventory tags productType createdAt' +
  ' catName: metafield(namespace: "custom", key: "category_filter_name") { value }' +
  ' catImg: metafield(namespace: "custom", key: "category_filter_image") { value reference { ... on MediaImage { image { url } } } }' +
  ' colorMeta: metafield(namespace: "custom", key: "product_variant_name") { value }' +
  ' ownRating: metafield(namespace: "custom", key: "review_rating") { value }' +
  ' ownCount: metafield(namespace: "custom", key: "review_count") { value }' +
  ' ratingMeta: metafield(namespace: "loox", key: "avg_rating") { value }' +
  ' ratersMeta: metafield(namespace: "loox", key: "num_reviews") { value }' +
  ' colorGroup: metafield(namespace: "custom", key: "product_variants") { value }' +
  ' images(first: 4) { edges { node { url(transform: {maxWidth: 440}) } } }' +
  ' plPrice: metafield(namespace: "custom", key: "prelaunch_price") { value } plCmp: metafield(namespace: "custom", key: "prelaunch_compare_at") { value }' +
  ' variants(first: 20) { edges { node { id price { amount } compareAtPrice { amount } availableForSale quantityAvailable selectedOptions { name value } } } }' +
  ' } } } } }'

type RawNode = Record<string, unknown>

/** BEST_SELLING order, 100 a page, stopping once MAX is reached (a page may overshoot, as in Python). */
export async function fetchCollectionNodes(handle: string): Promise<RawNode[]> {
  const nodes: RawNode[] = []
  let after: string | null = null
  for (;;) {
    const res = await fetch(STOREFRONT_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': STOREFRONT_TOKEN },
      body: JSON.stringify({ query: query(handle, after) }),
    })
    if (!res.ok) throw new Error(`Storefront API ${res.status} for ${handle}`)
    const json = await res.json() as {
      data?: { collection: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; edges: { node: RawNode }[] } } | null }
      errors?: { message: string }[]
    }
    if (json.errors?.length) throw new Error(`Storefront API: ${json.errors.map(e => e.message).join('; ')}`)
    const conn = json.data?.collection?.products
    if (!conn) throw new Error(`Collection "${handle}" not found on the Storefront API`)
    nodes.push(...conn.edges.map(e => e.node))
    if (!conn.pageInfo.hasNextPage || nodes.length >= MAX) return nodes
    after = conn.pageInfo.endCursor
  }
}

interface RawVariant {
  price: { amount: string }
  compareAtPrice?: { amount: string } | null
  quantityAvailable?: number | null
  selectedOptions: { name: string; value: string }[]
}

const DROP_IF_NULL = ['catName', 'catImg', 'colorMeta', 'ratingMeta', 'ratersMeta', 'colorGroup', 'plPrice', 'plCmp']

/** saw3_catalog.py's trim, in place: drop what the engine never reads, compact the variants to
 *  [[size, quantityAvailable, price, compareAt|null], …] and attach u30 by numeric product id. */
export function trimNode(n: RawNode, units: Map<string, number>): SnapNode {
  delete n.onlineStoreUrl
  const catImg = n.catImg as { reference?: unknown } | null | undefined
  if (catImg && !catImg.reference) delete catImg.reference
  for (const k of DROP_IF_NULL) if (n[k] == null) delete n[k]
  const edges = ((n.variants as { edges?: { node: RawVariant }[] } | undefined)?.edges) ?? []
  n.variantData = edges.map(({ node: v }) => [
    v.selectedOptions.find(o => o.name.toLowerCase() === 'size')?.value ?? 'Default',
    v.quantityAvailable || 0,
    v.price.amount,
    v.compareAtPrice?.amount ?? null,
  ])
  delete n.variants
  n.u30 = units.get(String(n.id ?? '').split('/').pop() ?? '') ?? 0
  return n as SnapNode
}

export function buildSnapshot(raw: RawNode[], units: Map<string, number>, t = Math.floor(Date.now() / 1000)): { snapshot: Snapshot; body: string } {
  const snapshot = { t, format: 2, nodes: raw.map(n => trimNode(n, units)) }
  return { snapshot, body: JSON.stringify(snapshot) }
}


// ── Ranking + diff (pure) ────────────────────────────────────────────────────────────────────

export type Gender = 'women' | 'men'
export const GENDERS: Gender[] = ['women', 'men']

/** The engine's prodGender: gender tags first (women before men), else the title prefix. */
export function genderOf(n: SnapNode): Gender | null {
  const t = (n.tags ?? []).map(x => x.toLowerCase().trim())
  if (t.includes('women topwear') || t.includes('women bottomwear')) return 'women'
  if (t.includes('men topwear') || t.includes('men bottomwear')) return 'men'
  const title = (n.title ?? '').toLowerCase()
  return title.startsWith('women ') ? 'women' : title.startsWith('men ') ? 'men' : null
}

export const categoryOf = (n: SnapNode) =>
  n.catName?.value?.trim() || n.productType?.trim() || 'Other'

const score = (u: number, s: number, mu: number, ms: number) => W_SALES * u / (mu || 1) + W_STOCK * s / (ms || 1)

export interface RankedCategory { name: string; u30: number; stock: number; top: string[] }

/** One gender's categories in page order, each with its leading colours (product titles).
 *  Sorts are stable, so ties keep the collection's BEST_SELLING order like the engine. */
export function rankCategories(nodes: SnapNode[], gender: Gender): RankedCategory[] {
  const groups = new Map<string, SnapNode[]>()
  for (const n of nodes) {
    if (genderOf(n) !== gender) continue
    const c = categoryOf(n)
    groups.set(c, [...(groups.get(c) ?? []), n])
  }
  const cats = [...groups].map(([name, list]) => {
    let mu = 0, ms = 0
    for (const p of list) { mu = Math.max(mu, p.u30 ?? 0); ms = Math.max(ms, p.totalInventory ?? 0) }
    const top = [...list]
      .sort((a, b) => score(b.u30 ?? 0, b.totalInventory ?? 0, mu, ms) - score(a.u30 ?? 0, a.totalInventory ?? 0, mu, ms))
      .slice(0, TOP_COLOURS).map(p => p.title)
    return {
      name, top,
      u30: list.reduce((a, p) => a + (p.u30 ?? 0), 0),
      stock: list.reduce((a, p) => a + (p.totalInventory ?? 0), 0),
    }
  })
  const mu = Math.max(0, ...cats.map(c => c.u30)), ms = Math.max(0, ...cats.map(c => c.stock))
  return cats.sort((a, b) => score(b.u30, b.stock, mu, ms) - score(a.u30, a.stock, mu, ms))
}

export interface CategoryMove {
  name: string
  /** 1-based rank; null = not on that side. */
  before: number | null
  after: number | null
  topBefore: string[]
  topAfter: string[]
}

export interface GenderDiff {
  gender: Gender
  /** Categories in their new order, then any that disappeared. */
  categories: CategoryMove[]
  reordered: boolean
  coloursChanged: number
}

export interface PageDiff {
  page: SubPage
  /** Epoch seconds of the snapshot now on the theme; null = no file yet. */
  beforeT: number | null
  beforeCount: number
  afterCount: number
  added: string[]
  removed: string[]
  genders: GenderDiff[]
  /** Node payload differs from the published file — worth a write. */
  changed: boolean
  /** Set when the guard refuses this page; it is not written. */
  error?: string
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

export function diffGender(before: SnapNode[], after: SnapNode[], gender: Gender): GenderDiff {
  const b = rankCategories(before, gender), a = rankCategories(after, gender)
  const bIdx = new Map(b.map((c, i) => [c.name, i]))
  const categories: CategoryMove[] = a.map((c, i) => {
    const j = bIdx.get(c.name)
    return { name: c.name, before: j === undefined ? null : j + 1, after: i + 1, topBefore: j === undefined ? [] : b[j].top, topAfter: c.top }
  })
  const aNames = new Set(a.map(c => c.name))
  b.forEach((c, j) => { if (!aNames.has(c.name)) categories.push({ name: c.name, before: j + 1, after: null, topBefore: c.top, topAfter: [] }) })
  return {
    gender,
    categories,
    reordered: categories.some(c => c.before !== c.after),
    coloursChanged: categories.filter(c => c.after !== null && c.before !== null && !same(c.topBefore, c.topAfter)).length,
  }
}

/** Null when the rebuild is safe to publish, else why not. */
export function guardSnapshot(before: Snapshot | null, after: Snapshot): string | null {
  if (!after.nodes.length) return 'The rebuild has 0 products — refusing to publish an empty page'
  const was = before?.nodes.length ?? 0
  if (was && after.nodes.length < was * (1 - MAX_DROP)) {
    return `The rebuild has ${after.nodes.length} products against ${was} live — more than half would disappear, refusing to publish`
  }
  return null
}

export function diffSnapshots(page: SubPage, before: Snapshot | null, after: Snapshot): PageDiff {
  const prev = before?.nodes ?? []
  const prevIds = new Set(prev.map(n => n.id)), nextIds = new Set(after.nodes.map(n => n.id))
  const error = guardSnapshot(before, after)
  return {
    page,
    beforeT: before?.t ?? null,
    beforeCount: prev.length,
    afterCount: after.nodes.length,
    added: after.nodes.filter(n => !prevIds.has(n.id)).map(n => n.title),
    removed: prev.filter(n => !nextIds.has(n.id)).map(n => n.title),
    genders: GENDERS.map(g => diffGender(prev, after.nodes, g)),
    changed: JSON.stringify(prev) !== JSON.stringify(after.nodes),
    ...(error ? { error } : {}),
  }
}

/** One readable line per page for the history log, e.g.
 *  "Shop All Shirts: 95 products (+2 −1) · Women: Linen Shirt 3→1, Oxford Shirt 1→2 · Men: order unchanged" */
export function summaryLine(d: PageDiff): string {
  const head = `${d.page.title}: ${d.afterCount} products (+${d.added.length} −${d.removed.length})`
  const parts = d.genders.map(g => {
    const moves = g.categories.filter(c => c.before !== c.after)
      .map(c => `${c.name} ${c.before ?? 'new'}→${c.after ?? 'gone'}`)
    const label = g.gender === 'women' ? 'Women' : 'Men'
    const colours = g.coloursChanged ? `, top colours changed in ${g.coloursChanged}` : ''
    return `${label}: ${moves.length ? moves.join(', ') : 'order unchanged'}${colours}`
  })
  return [head, ...parts].join(' · ')
}

// ── Plan ─────────────────────────────────────────────────────────────────────────────────────

export interface SyncPlan {
  theme: Theme
  diffs: PageDiff[]
  /** New file body per source handle — only for pages that built. */
  bodies: Map<string, string>
}

/** Discover, rebuild and diff every sub-page. Reads only; the caller decides what to write.
 *  A page that fails to build carries the error and no body — the others still go through. */
export async function planSync(client: ShopifyClient): Promise<SyncPlan> {
  const theme = await mainTheme(client)
  const pages = await discoverSubPages(client, theme.id)
  const [current, units] = await Promise.all([readSnapshots(client, theme.id, pages), salesLast30d(client)])
  const bodies = new Map<string, string>()
  const diffs = await Promise.all(pages.map(async (page): Promise<PageDiff> => {
    const before = current.get(page.source) ?? null
    try {
      const { snapshot, body } = buildSnapshot(await fetchCollectionNodes(page.source), units)
      bodies.set(page.source, body)
      return diffSnapshots(page, before, snapshot)
    } catch (e) {
      return {
        page, beforeT: before?.t ?? null, beforeCount: before?.nodes.length ?? 0, afterCount: 0,
        added: [], removed: [], genders: [], changed: false, error: e instanceof Error ? e.message : String(e),
      }
    }
  }))
  return { theme, diffs, bodies }
}

// ── History ──────────────────────────────────────────────────────────────────────────────────

/** Push log — one entry per publish that wrote something, newest first, in a shop metafield. */
const NAMESPACE = 'custom'
const KEY = 'subpage_snapshot_history'
const CAP = 40

export interface SnapshotPush {
  id: string
  ts: string
  user: string
  theme: string
  /** summaryLine per page written, plus one line per page refused. */
  lines: string[]
  written: number
  failed: number
}

export async function readSnapshotHistory(client: ShopifyClient): Promise<{ shopId: string; history: SnapshotPush[] }> {
  const d = await client.graphql<{ shop: { id: string; mf: { value: string } | null } }>(
    `{ shop { id mf: metafield(namespace: "${NAMESPACE}", key: "${KEY}") { value } } }`)
  let history: SnapshotPush[] = []
  try { history = d.shop.mf ? JSON.parse(d.shop.mf.value) : [] } catch { history = [] }
  return { shopId: d.shop.id, history }
}

export async function appendSnapshotPush(client: ShopifyClient, push: SnapshotPush): Promise<SnapshotPush[]> {
  const { shopId, history } = await readSnapshotHistory(client)
  const next = [push, ...history].slice(0, CAP)
  const d = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: shopId, namespace: NAMESPACE, key: KEY, type: 'json', value: JSON.stringify(next) }] })
  const errs = d.metafieldsSet.userErrors
  if (errs.length) throw new Error(errs.map(e => e.message).join('; '))
  return next
}
