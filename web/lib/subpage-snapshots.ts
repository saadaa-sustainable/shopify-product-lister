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
import { isAbHidden } from '@/lib/ab-copy'
import { mainTheme, readThemeFiles, writeThemeFile, type Theme } from '@/lib/theme-file'

const STOREFRONT_API = 'https://saadaa-design.myshopify.com/api/2025-10/graphql.json'
/** Public token — the theme ships it in its own source. */
export const STOREFRONT_TOKEN = process.env.SHOPIFY_STOREFRONT_TOKEN || '388bd37219d8ab7daee1c58a23c03cc8'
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
export async function readSnapshots(client: ShopifyClient, themeId: string, pages: readonly Pick<SubPage, 'source'>[]): Promise<Map<string, Snapshot>> {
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
export async function fetchCollectionNodes(handle: string, max = MAX): Promise<RawNode[]> {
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
    if (!conn.pageInfo.hasNextPage || nodes.length >= max) return nodes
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
  const snapshot = { t, format: 2, nodes: raw.filter(n => !isAbHidden(n.tags as string[] | undefined)).map(n => trimNode(n, units)) }
  return { snapshot, body: JSON.stringify(snapshot) }
}


// ── Snapshots outside the sub-pages ──────────────────────────────────────────────────────────

/** Other live pages on the same engine. Nothing rebuilt their files between 28 Oct and 23 Dec 2026, so for the first 10 seconds
 *  they showed old prices (Men Cotton Pant ₹899 when it was ₹999). `max` = products in the file. */
export const STORE_SNAPSHOTS: readonly { source: string; title: string; max?: number }[] = [
  { source: 'women-shop-all', title: 'Shop All Women 3, 4 and 5' },
  { source: 'shop-all-men-2', title: 'Shop All Men 3, 4 and 5' },
  { source: 'broken-sizes', title: 'Broken Sizes and Sizes In Stock', max: 600 },
  { source: 'get2-discounted-products', title: 'Get 2' },
]

export interface StoreResult { source: string; title: string; status: 'written' | 'unchanged' | 'failed'; products: number; error?: string }

/** These files carry no 30-day units: the pages were ranked without them, and adding units would change their order. */
export function buildStoreSnapshot(raw: RawNode[], t?: number): { snapshot: Snapshot; body: string } {
  const { snapshot } = buildSnapshot(raw, new Map(), t)
  for (const n of snapshot.nodes) delete n.u30
  return { snapshot, body: JSON.stringify(snapshot) }
}

/** Rebuilds and writes each file that changed. Same guard as the sub-pages; one failing page never stops the others. */
export async function refreshStoreSnapshots(client: ShopifyClient, theme: Theme, opts: { actor?: string; runId?: string | null } = {}): Promise<StoreResult[]> {
  return Promise.all(STORE_SNAPSHOTS.map(async ({ source, title, max }): Promise<StoreResult> => {
    let products = 0
    try {
      const { snapshot, body } = buildStoreSnapshot(await fetchCollectionNodes(source, max))
      products = snapshot.nodes.length
      const before = (await readSnapshots(client, theme.id, [{ source }])).get(source) ?? null
      const refused = guardSnapshot(before, snapshot)
      if (refused) throw new Error(refused)
      if (before && JSON.stringify(before.nodes) === JSON.stringify(snapshot.nodes)) return { source, title, status: 'unchanged', products }
      await writeThemeFile(client, theme.id, snapshotFile(source), body, opts)
      return { source, title, status: 'written', products }
    } catch (e) {
      return { source, title, status: 'failed', products, error: e instanceof Error ? e.message : String(e) }
    }
  }))
}

// ── Ranking + diff (pure) ────────────────────────────────────────────────────────────────────

export type Gender = 'women' | 'men'
export const GENDERS: Gender[] = ['women', 'men']
const GENDER_LABEL: Record<Gender, string> = { women: 'Women', men: 'Men' }
/** Style rows each preview phone draws. */
const PHONE_ROWS = 3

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

/** One storefront card, as the saw3 engine's normalize() would draw it. */
export interface Card {
  id: string
  img: string
  colour: string
  /** "S – 4XL" over the sizes in stock (all sizes when none are). */
  sizes: string
  price: number
  mrp: number
  /** Whole percent off MRP. */
  off: number
  /** 0 = no reviews yet ("New" on the card). */
  rating: number
  count: number
  /** After side only: places moved inside its style, + = up. Absent when it held its place. */
  move?: number
  /** After side only: not in this style's list before tonight. */
  fresh?: boolean
}

const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '4XL', '5XL', '6XL']
const sizeRank = (s: string) => { const i = SIZE_ORDER.indexOf(s.toUpperCase()); return i === -1 ? 99 : i }
const val = (n: SnapNode, k: string) => String((n[k] as { value?: unknown } | undefined)?.value ?? '')

/** normalize() in assets/saw3.js: price from the first in-stock variant, the Lister pre-launch
 *  price over it, MRP = compare-at when above price else price × 2, the product's own rating
 *  before the Loox family figure. */
export function toCard(n: SnapNode): Card {
  const vd = (n.variantData as [string, number, string, string | null][] | undefined) ?? []
  const v = vd.find(x => x[1] > 0) ?? vd[0]
  let price = parseFloat(v?.[2] ?? '0') || 0
  let cmp = parseFloat(v?.[3] ?? '0') || 0
  const pl = parseFloat(val(n, 'plPrice')) || 0
  if (pl > 0) { price = pl; const plc = parseFloat(val(n, 'plCmp')) || 0; cmp = plc > pl ? plc : 0 }
  const mrp = cmp > price ? cmp : price * 2
  const sized = vd.filter(x => x[0] !== 'Default')
  const pool = sized.some(x => x[1] > 0) ? sized.filter(x => x[1] > 0) : sized
  const sizes = [...new Set(pool.map(x => x[0]))].sort((a, b) => sizeRank(a) - sizeRank(b))
  const images = (n.images as { edges?: { node: { url: string } }[] } | undefined)?.edges ?? []
  return {
    id: n.id,
    img: images[0]?.node.url ?? '',
    colour: val(n, 'colorMeta').trim() || n.title,
    sizes: sizes.length > 1 ? `${sizes[0]} – ${sizes[sizes.length - 1]}` : sizes[0] ?? '',
    price, mrp,
    off: mrp > 0 ? Math.round((1 - price / mrp) * 100) : 0,
    rating: parseFloat(val(n, 'ownRating') || val(n, 'ratingMeta')) || 0,
    count: parseInt(val(n, 'ownCount') || val(n, 'ratersMeta'), 10) || 0,
  }
}

export interface RankedCategory { name: string; u30: number; stock: number; products: SnapNode[] }

/** One gender's styles in page order, each with its colours in page order. Sorts are stable, so
 *  ties keep the collection's BEST_SELLING order like the engine. */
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
    return {
      name,
      products: [...list].sort((a, b) => score(b.u30 ?? 0, b.totalInventory ?? 0, mu, ms) - score(a.u30 ?? 0, a.totalInventory ?? 0, mu, ms)),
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
}

/** A colour that changes place inside its style, within the top 4 the page shows. */
export interface ColourMove { id: string; img: string; colour: string; style: string; from: number; to: number }

export interface RowView { name: string; cards: Card[] }

/** An old → new slot pair inside a style's "What moves" window, 0-based. */
export interface SlotLink { from: number; to: number }

/** One style where colours change places: its top-N colours live now and after tonight, with a
 *  link from each colour's old slot to its new one. */
export interface StyleChange {
  name: string
  /** "Blush Pink No. 5 → No. 3 · 2 more" */
  summary: string
  before: Card[]
  after: Card[]
  links: SlotLink[]
}

/** The rank window for a style: the top N that includes every moved colour (never fewer than the
 *  TOP_COLOURS the page shows, unless the style is smaller), and the old → new slot of every
 *  colour that is inside the window on both sides. A move counts when either slot is visible on
 *  the page — the same rule as ColourMove. */
export function slotWindow(beforeIds: string[], afterIds: string[]): { n: number; links: SlotLink[] } {
  const was = new Map(beforeIds.map((id, i) => [id, i]))
  let n = Math.min(TOP_COLOURS, Math.max(beforeIds.length, afterIds.length))
  afterIds.forEach((id, to) => {
    const from = was.get(id)
    if (from !== undefined && from !== to && (from < TOP_COLOURS || to < TOP_COLOURS)) n = Math.max(n, from + 1, to + 1)
  })
  const links: SlotLink[] = []
  afterIds.slice(0, n).forEach((id, to) => {
    const from = was.get(id)
    if (from !== undefined && from < n) links.push({ from, to })
  })
  return { n, links }
}

export interface GenderDiff {
  gender: Gender
  /** Colours of this gender after tonight. */
  count: number
  /** Styles in their new order, then any that disappeared. */
  categories: CategoryMove[]
  reordered: boolean
  moves: ColourMove[]
  /** The first style rows of the page, live now and after tonight, top 4 cards each. */
  before: RowView[]
  after: RowView[]
  /** Styles where colours change places, in tonight's style order. */
  changes: StyleChange[]
  headline: string
  subline: string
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
  /** One plain line for the page card, e.g. "2 colours move tonight". */
  tonight: string
  /** Set when the guard refuses this page; it is not written. */
  error?: string
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The first PHONE_ROWS styles, plus any later style where a colour moves — so every move tonight
 *  is visible on the phones. */
function rows(cats: RankedCategory[], moved: Set<string>): RowView[] {
  return cats.filter((c, i) => i < PHONE_ROWS || moved.has(c.name))
    .map(c => ({ name: c.name, cards: c.products.slice(0, TOP_COLOURS).map(toCard) }))
}

function headlineOf(moves: ColourMove[], reordered: boolean): string {
  const swap = moves.length === 2 && moves[0].style === moves[1].style && moves[0].from === moves[1].to && moves[1].from === moves[0].to
  if (swap) return '2 colours swap places'
  if (moves.length && reordered) return `Styles reorder and ${plural(moves.length, 'colour')} move${moves.length === 1 ? 's' : ''}`
  if (moves.length) return `${plural(moves.length, 'colour')} move${moves.length === 1 ? 's' : ''}`
  if (reordered) return 'Styles change order'
  return 'Nothing moves tonight'
}

function sublineOf(moves: ColourMove[], cats: CategoryMove[], count: number): string {
  const styleMove = cats.find(c => c.before !== null && c.after !== null && c.after < c.before)
  const riser = moves.find(m => m.to < m.from)
  if (riser) {
    return `${riser.colour} now scores higher on 30-day sales and stock, so it takes the No. ${riser.to} spot in ${riser.style}. ` +
      (styleMove ? `${styleMove.name} also moves up to No. ${styleMove.after}.` : 'Styles keep their order.')
  }
  if (styleMove) return `${styleMove.name} moves up to No. ${styleMove.after} on 30-day sales and stock. Colours inside each style keep their order.`
  if (moves.length) return 'A colour drops out of its style’s top 4 as others overtake it on sales and stock.'
  return `Sales and stock still rank every style and colour the same way, so this page stays exactly as it is. ${plural(count, 'colour')} checked.`
}

export function diffGender(before: SnapNode[], after: SnapNode[], gender: Gender): GenderDiff {
  const b = rankCategories(before, gender), a = rankCategories(after, gender)
  const bIdx = new Map(b.map((c, i) => [c.name, i]))
  const categories: CategoryMove[] = a.map((c, i) => {
    const j = bIdx.get(c.name)
    return { name: c.name, before: j === undefined ? null : j + 1, after: i + 1 }
  })
  const aNames = new Set(a.map(c => c.name))
  b.forEach((c, j) => { if (!aNames.has(c.name)) categories.push({ name: c.name, before: j + 1, after: null }) })

  // Colour moves: inside a style present on both sides, any colour whose place changes and that
  // sits in the visible top 4 on either side.
  const moves: ColourMove[] = []
  const was = new Map<string, Map<string, number>>()
  for (const cat of a) {
    const j = bIdx.get(cat.name)
    if (j === undefined) continue
    const pos = new Map(b[j].products.map((p, i) => [p.id, i + 1]))
    was.set(cat.name, pos)
    cat.products.forEach((p, i) => {
      const from = pos.get(p.id), to = i + 1
      if (from === undefined || from === to || (from > TOP_COLOURS && to > TOP_COLOURS)) return
      const card = toCard(p)
      moves.push({ id: p.id, img: card.img, colour: card.colour, style: cat.name, from, to })
    })
  }
  const moved = new Set(moves.map(m => m.style))
  const afterRows = rows(a, moved)
  for (const row of afterRows) {
    const pos = was.get(row.name)
    if (!pos) continue
    row.cards.forEach((c, i) => {
      const from = pos.get(c.id)
      if (from === undefined) c.fresh = true
      else if (from !== i + 1) c.move = from - (i + 1)
    })
  }
  moves.sort((x, y) => x.to - y.to)

  const changes: StyleChange[] = a.filter(c => moved.has(c.name)).map(cat => {
    const prev = b[bIdx.get(cat.name)!].products
    const { n, links } = slotWindow(prev.map(p => p.id), cat.products.map(p => p.id))
    const mine = moves.filter(m => m.style === cat.name)
    const lead = mine.find(m => m.to < m.from) ?? mine[0]
    return {
      name: cat.name,
      summary: `${lead.colour} No. ${lead.from} → No. ${lead.to}${mine.length > 1 ? ` · ${mine.length - 1} more` : ''}`,
      before: prev.slice(0, n).map(toCard),
      after: cat.products.slice(0, n).map(toCard),
      links,
    }
  })

  const reordered = categories.some(c => c.before !== c.after)
  const count = after.filter(n => genderOf(n) === gender).length
  return {
    gender, count, categories, reordered, moves, changes,
    before: rows(b, moved), after: afterRows,
    headline: headlineOf(moves, reordered),
    subline: sublineOf(moves, categories, count),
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

function tonightOf(genders: GenderDiff[], error?: string): string {
  // Short on purpose: it shares one line with the sync age on a page card.
  if (error) return 'Sync refused tonight'
  const active = genders.filter(g => g.moves.length || g.reordered)
  if (!active.length) return 'No change tonight'
  const moves = active.reduce((n, g) => n + g.moves.length, 0)
  if (!moves) return 'Styles reorder tonight'
  return `${plural(moves, 'colour')} move${moves === 1 ? 's' : ''} tonight`
}

export function diffSnapshots(page: SubPage, before: Snapshot | null, after: Snapshot): PageDiff {
  const prev = before?.nodes ?? []
  const prevIds = new Set(prev.map(n => n.id)), nextIds = new Set(after.nodes.map(n => n.id))
  const error = guardSnapshot(before, after) ?? undefined
  const genders = GENDERS.map(g => diffGender(prev, after.nodes, g))
  return {
    page,
    beforeT: before?.t ?? null,
    beforeCount: prev.length,
    afterCount: after.nodes.length,
    added: after.nodes.filter(n => !prevIds.has(n.id)).map(n => n.title),
    removed: prev.filter(n => !nextIds.has(n.id)).map(n => n.title),
    genders,
    changed: JSON.stringify(prev) !== JSON.stringify(after.nodes),
    tonight: tonightOf(genders, error),
    ...(error ? { error } : {}),
  }
}

/** One readable line per page for the change log, e.g.
 *  "Shop All Shirts: 95 products (+2 −1) · Women: Linen Shirt 3→1, 2 colours move · Men: order unchanged" */
export function summaryLine(d: PageDiff): string {
  const head = `${d.page.title}: ${d.afterCount} products (+${d.added.length} −${d.removed.length})`
  const parts = d.genders.map(g => {
    const moves = g.categories.filter(c => c.before !== c.after)
      .map(c => `${c.name} ${c.before ?? 'new'}→${c.after ?? 'gone'}`)
    const colours = g.moves.length ? `${moves.length ? ', ' : ''}${plural(g.moves.length, 'colour')} move` : ''
    return `${GENDER_LABEL[g.gender]}: ${moves.length || colours ? moves.join(', ') + colours : 'order unchanged'}`
  })
  return [head, ...parts].join(' · ')
}

/** The plain-English sentence the history timeline shows for a page. */
export function historySentence(d: PageDiff): string {
  if (d.error) return `Not published — ${d.error}`
  const live = d.genders.filter(g => g.count)
  if (!d.beforeCount) {
    const leads = live.filter(g => g.after[0]).map(g => `${g.after[0].name} leads ${GENDER_LABEL[g.gender]}`)
    return [`First snapshot · ${plural(d.afterCount, 'colour')}`, leads.join(', ')].filter(Boolean).join(' · ')
  }
  const parts = live.map(g => {
    const styles = g.categories.filter(c => c.before !== null && c.after !== null && c.after < c.before)
      .map(c => `${c.name} moves up to No. ${c.after}`)
    const inStyles = [...new Set(g.moves.map(m => m.style))]
    const colours = g.moves.length ? `${plural(g.moves.length, 'colour')} move in ${inStyles.join(' and ')}` : ''
    const said = [...styles.slice(0, 2), colours].filter(Boolean)
    return `${GENDER_LABEL[g.gender]}: ${said.length ? said.join('; ') : 'no change'}`
  })
  const extra = [d.added.length ? `${plural(d.added.length, 'new colour')}` : '', d.removed.length ? `${plural(d.removed.length, 'colour')} gone` : ''].filter(Boolean)
  const quiet = parts.every(p => p.endsWith('no change'))
  return [quiet ? `No change for ${live.map(g => GENDER_LABEL[g.gender]).join(' or ')}` : parts.join(' · '), ...extra].join(' · ')
}

/** The page's No. 1 colour after tonight — Women first, as the gender popup lists it. */
export function leadCard(d: Pick<PageDiff, 'genders'>): { card: Card; style: string } | null {
  for (const g of d.genders) if (g.after[0]?.cards[0]) return { card: g.after[0].cards[0], style: g.after[0].name }
  return null
}

// ── Page summary (status) ────────────────────────────────────────────────────────────────────

export interface PageSummary extends SubPage {
  t: number | null
  count: number
  womenCount: number
  menCount: number
  /** The card strip: Women's lead style top 2, then Men's, topped up to 4. */
  photos: { img: string; colour: string }[]
  /** No. 1 colour on the page right now, for the hero fan. */
  lead: { img: string; colour: string; style: string } | null
}

export function summarisePage(page: SubPage, snap: Snapshot | null): PageSummary {
  const nodes = snap?.nodes ?? []
  const lead = GENDERS.map(g => rankCategories(nodes, g)[0]).filter((c): c is RankedCategory => !!c)
  const picked = lead.flatMap(c => c.products.slice(0, 2))
  const rest = lead.flatMap(c => c.products.slice(2))
  const photos = [...picked, ...rest].slice(0, 4).map(toCard).map(c => ({ img: c.img, colour: c.colour }))
  const first = lead[0]?.products[0]
  return {
    ...page,
    t: snap?.t ?? null,
    count: nodes.length,
    womenCount: nodes.filter(n => genderOf(n) === 'women').length,
    menCount: nodes.filter(n => genderOf(n) === 'men').length,
    photos,
    lead: first ? { img: toCard(first).img, colour: toCard(first).colour, style: lead[0].name } : null,
  }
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
        added: [], removed: [], genders: [], changed: false, tonight: 'Rebuild failed tonight',
        error: e instanceof Error ? e.message : String(e),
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

/** One page in a history entry: the page's No. 1 photo and a plain-English sentence. */
export interface HistoryRow { page: string; thumb: string; text: string }

export interface SnapshotPush {
  id: string
  ts: string
  user: string
  theme: string
  /** summaryLine per page written, plus one line per page refused. */
  lines: string[]
  /** Added 2026-10-03 for the timeline; older entries only have `lines`. */
  rows?: HistoryRow[]
  written: number
  failed: number
}

const LEGACY_HEAD = /^(\d+) products \(\+(\d+) −(\d+)\)$/

/** A history line written before rows existed ("Shop All Kurtas: 143 products (+143 −0) · Women:
 *  Short Kurta new→1, … · Men: …") as the plain sentence the timeline shows. Never the arrow list. */
export function legacyRow(line: string): HistoryRow {
  const i = line.indexOf(': ')
  if (i <= 0) return { page: 'Sync', thumb: '', text: line }
  const page = line.slice(0, i), rest = line.slice(i + 2)
  if (rest.startsWith('NOT published')) return { page, thumb: '', text: `Not published${rest.slice('NOT published'.length)}` }
  const [head, ...parts] = rest.split(' · ')
  const m = LEGACY_HEAD.exec(head)
  const count = m ? +m[1] : 0, added = m ? +m[2] : 0, removed = m ? +m[3] : 0

  const genders = parts.map(part => {
    const j = part.indexOf(': ')
    const label = j > 0 ? part.slice(0, j) : part
    const tokens = (j > 0 ? part.slice(j + 2) : '').split(', ').filter(Boolean)
    const styles: { name: string; from: string; to: string }[] = []
    let topIn = 0, colours = 0
    for (const t of tokens) {
      const top = /^top colours changed in (\d+)$/.exec(t), col = /^(\d+) colours? move$/.exec(t), mv = /^(.*) (\d+|new)→(\d+|gone)$/.exec(t)
      if (top) topIn = +top[1]
      else if (col) colours = +col[1]
      else if (mv) styles.push({ name: mv[1], from: mv[2], to: mv[3] })
    }
    return { label, styles, topIn, colours }
  })

  const allNew = genders.some(g => g.styles.length) && genders.every(g => g.styles.every(s => s.from === 'new'))
  if (allNew) {
    const leads = genders.map(g => g.styles.find(s => s.to === '1')).map((s, k) => (s ? `${s.name} leads ${genders[k].label}` : '')).filter(Boolean)
    return { page, thumb: '', text: [`First snapshot · ${plural(count, 'colour')}`, leads.join(', ')].filter(Boolean).join(' · ') }
  }
  const said = genders.map(g => {
    const bits = [
      ...g.styles.filter(s => s.from !== 'new' && s.to !== 'gone' && +s.to < +s.from).slice(0, 2).map(s => `${s.name} moves up to No. ${s.to}`),
      g.topIn ? `Top colours changed in ${plural(g.topIn, 'style')}` : '',
      g.colours ? `${plural(g.colours, 'colour')} move` : '',
    ].filter(Boolean)
    return bits.length ? `${bits.join(', ')} for ${g.label}` : `${g.label} unchanged`
  })
  const quiet = said.every(x => x.endsWith('unchanged'))
  const extra = [added ? plural(added, 'new colour') : '', removed ? `${plural(removed, 'colour')} gone` : ''].filter(Boolean)
  return { page, thumb: '', text: [quiet ? 'No change' : said.join('; '), ...extra].join(' · ') }
}

/** History as the timeline draws it: every entry has rows (old entries converted), and a row
 *  with no stored photo borrows the page's current No. 1. */
export function historyForDisplay(history: SnapshotPush[], pages: Pick<PageSummary, 'title' | 'lead'>[]): SnapshotPush[] {
  const photo = new Map(pages.map(p => [p.title, p.lead?.img ?? '']))
  return history.map(h => ({
    ...h,
    rows: (h.rows?.length ? h.rows : h.lines.map(legacyRow)).map(r => ({ ...r, thumb: r.thumb || photo.get(r.page) || '' })),
  }))
}

export function historyRow(d: PageDiff): HistoryRow {
  return { page: d.page.title, thumb: leadCard(d)?.card.img ?? '', text: historySentence(d) }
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

// ── Last run ─────────────────────────────────────────────────────────────────────────────────

/** The newest publish run, written on EVERY run (history only gets an entry when something was
 *  written or refused), so "last run" stays true on quiet nights. Overwritten each time. */
const LAST_RUN_KEY = 'subpage_snapshot_last_run'

export type RunPageStatus = 'written' | 'unchanged' | 'refused' | 'failed'

export interface LastRun {
  ts: string
  trigger: 'cron' | 'manual'
  by: string
  durationMs: number
  pages: { title: string; status: RunPageStatus; reason?: string }[]
  /** The whole run failed before any page was decided. */
  error?: string
}

/** Each page's outcome. "refused" = the guard said no; "failed" = the page could not be rebuilt
 *  (no diff genders) or its write failed. */
export function runPages(diffs: PageDiff[], written: string[]): LastRun['pages'] {
  return diffs.map(d => {
    if (written.includes(d.page.source)) return { title: d.page.title, status: 'written' }
    if (!d.error) return { title: d.page.title, status: 'unchanged' }
    const failed = d.error.startsWith('Write failed') || !d.genders.length
    return { title: d.page.title, status: failed ? 'failed' : 'refused', reason: d.error }
  })
}

export async function readLastRun(client: ShopifyClient): Promise<LastRun | null> {
  const d = await client.graphql<{ shop: { mf: { value: string } | null } }>(
    `{ shop { mf: metafield(namespace: "${NAMESPACE}", key: "${LAST_RUN_KEY}") { value } } }`)
  try { return d.shop.mf ? JSON.parse(d.shop.mf.value) as LastRun : null } catch { return null }
}

export async function writeLastRun(client: ShopifyClient, run: LastRun): Promise<void> {
  const d = await client.graphql<{ shop: { id: string } }>(`{ shop { id } }`)
  const r = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: d.shop.id, namespace: NAMESPACE, key: LAST_RUN_KEY, type: 'json', value: JSON.stringify(run) }] })
  const errs = r.metafieldsSet.userErrors
  if (errs.length) throw new Error(errs.map(e => e.message).join('; '))
}
