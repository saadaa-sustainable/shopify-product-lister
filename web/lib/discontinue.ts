import type { ShopifyClient } from '@/lib/shopify-client'
import type { ProductMasterRow } from '@/lib/master-hub'
import { retag } from '@/lib/broken-inventory'

/**
 * Discontinue — a product is discontinued when it carries the Shopify tag below.
 * Shopify is the only store of that fact (the tag was already on the catalogue
 * before this control existed), so nothing here can drift from the storefront.
 *
 * Two levels, one rule:
 *   code level   → every Shopify product (colour) of the style code
 *   colour level → that one Shopify product only
 * Which products belong to a code comes from the warehouse (product_master),
 * the same rows the Master Hub cards are drawn from: what the card shows is
 * what gets tagged.
 */
export const DISCONTINUED_TAG = 'discontinued'

export type DiscontinueAction = 'discontinue' | 'revert'

/**
 * A step that must answer within `ms`, or fail with a sentence the popup can show. None of the
 * outbound calls here (Google Sheets, Shopify, Supabase) has a timeout of its own: on 17 Dec 2026
 * one stalled and the first live run sat until the platform killed it at 60 s, having written nothing.
 * The call itself is not cancelled; whatever it did is read back from Shopify by the next check.
 */
export async function within<T>(what: string, ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const stall = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} did not answer in ${Math.round(ms / 1000)} seconds. Check again: anything already done is skipped.`)), ms)
  })
  try {
    return await Promise.race([work, stall])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Who may discontinue or revert (owner, 17 Dec 2026: "for now only Sohan, Devesh and founders").
 * Sohan Rawat, Devesh Bhargava, and the founders Mahesh Tekwani and Akshay Shivpuri (the "AK / MT"
 * who give Final Approval on the Production Sheet). Matched on the signed-in email, not the role:
 * every other admin and uploader sees the badges but no buttons. DISCONTINUE_EMAILS (comma list)
 * replaces this list without a code change.
 */
export const DISCONTINUE_EMAILS = ['fabricwarehouse@saadaa.in', 'devesh@saadaa.in', 'mahesh@saadaa.in', 'akshay@saadaa.in']

export function canDiscontinue(user: { email?: string | null } | null | undefined, configured = process.env.DISCONTINUE_EMAILS): boolean {
  const email = user?.email?.trim().toLowerCase()
  if (!email) return false
  const list = configured?.trim() ? configured.split(',').map(e => e.trim().toLowerCase()).filter(Boolean) : DISCONTINUE_EMAILS
  return list.includes(email)
}

/** One Shopify product (= one colour) inside one style code. */
export interface FamilyProduct {
  id: string
  code: string
  /** Colour codes it sells under (SDCPSG); the size suffix some rows carry is dropped. */
  colorSkus: string[]
  title: string
  color: string | null
  status: string | null
}

export type WarehouseRow = Pick<ProductMasterRow,
  'shopify_product_id' | 'base_sku' | 'color_sku' | 'variant_sku' | 'product_title' | 'color' | 'shopify_status'>

/** SDCPBG_2XL → SDCPBG (the warehouse stores the size on some colour codes). */
export const colourCode = (sku: string) => sku.trim().toUpperCase().split('_')[0]

/**
 * Variant rows → one entry per (style code, Shopify product). A product sold
 * under two codes appears under each, so either card can discontinue it.
 */
export function familyProducts(rows: readonly WarehouseRow[]): FamilyProduct[] {
  const out = new Map<string, FamilyProduct>()
  for (const row of rows) {
    const id = row.shopify_product_id?.trim()
    if (!id) continue
    const code = (row.base_sku ?? row.variant_sku).trim().toUpperCase()
    const key = `${code}|${id}`
    const sku = colourCode(row.color_sku ?? row.variant_sku)
    const hit = out.get(key)
    if (hit) {
      if (!hit.colorSkus.includes(sku)) hit.colorSkus.push(sku)
      continue
    }
    out.set(key, { id, code, colorSkus: [sku], title: row.product_title ?? sku, color: row.color || null, status: row.shopify_status })
  }
  return [...out.values()].sort((a, b) => a.code.localeCompare(b.code) || a.title.localeCompare(b.title))
}

export type DiscontinueScope =
  | { level: 'code'; code: string }
  | { level: 'colour'; code: string; productId: string }

/** THE rule: a code takes every colour of the code, a colour takes itself and nothing else. */
export function scopeProducts(products: readonly FamilyProduct[], scope: DiscontinueScope): FamilyProduct[] {
  const code = scope.code.trim().toUpperCase()
  const family = products.filter(p => p.code === code)
  return scope.level === 'code' ? family : family.filter(p => p.id === scope.productId)
}

export interface PlanProduct extends FamilyProduct {
  /** Carries the tag right now. */
  tagged: boolean
  /** This run changes it (false = already in the wanted state). */
  write: boolean
}

export interface DiscontinuePlan {
  action: DiscontinueAction
  tag: string
  products: PlanProduct[]
  /** How many products this run writes to. */
  writes: number
}

/** Targets + who is tagged today → exactly what would be written. Idempotent: no-ops are listed, not written. */
export function planDiscontinue(action: DiscontinueAction, targets: readonly FamilyProduct[], tagged: ReadonlySet<string>): DiscontinuePlan {
  const seen = new Set<string>()
  const products: PlanProduct[] = []
  for (const p of targets) {
    if (seen.has(p.id)) continue
    seen.add(p.id)
    const has = tagged.has(p.id)
    products.push({ ...p, tagged: has, write: action === 'discontinue' ? !has : has })
  }
  return { action, tag: DISCONTINUED_TAG, products, writes: products.filter(p => p.write).length }
}

export interface CodeState { total: number; discontinued: number }

/** Style code → how many of its colours are discontinued (drives the card badge). */
export function discontinueByCode(products: readonly FamilyProduct[], tagged: ReadonlySet<string>): Record<string, CodeState> {
  const out: Record<string, CodeState> = {}
  for (const p of products) {
    const s = (out[p.code] ??= { total: 0, discontinued: 0 })
    s.total += 1
    if (tagged.has(p.id)) s.discontinued += 1
  }
  return out
}

export type CodeVerdict = 'none' | 'some' | 'all'
export const codeVerdict = (s: CodeState | undefined): CodeVerdict =>
  !s || s.discontinued === 0 ? 'none' : s.discontinued >= s.total ? 'all' : 'some'

// ── Production Sheet · DISCONTINUE tab ───────────────────────────────────────

export const PRODUCTION_SHEET_ID = '1goe5XW1FUdgSFfKZEalHvqI2TMxNY0IN5qq4Gs2xR-g'
export const PRODUCTION_SHEET_TAB = 'DISCONTINUE'

export interface SheetRow {
  /** 1-based row in the tab. */
  row: number
  type: 'product' | 'colour'
  code: string
  /** "Varient Code" — style code + colour (SDCPSG). */
  variantCode: string
  name: string
  colour: string
  reason: string
  /** "Final Approval of AK / MT" ticked. */
  approved: boolean
}

const norm = (s: unknown) => String(s ?? '').trim()
const COLS: Record<'type' | 'code' | 'variant' | 'name' | 'colour' | 'reason' | 'approved', [RegExp, number]> = {
  type: [/^discontinue type/i, 0], code: [/^product code/i, 2], variant: [/^vari[ea]nt code/i, 3], name: [/^product name/i, 4],
  colour: [/^colou?r$/i, 5], reason: [/^primary reason/i, 9], approved: [/^final approval/i, 11],
}

/**
 * Tab values → rows. Columns are found by header name (the team reorders this
 * sheet), falling back to today's positions. Blank and repeated lines are dropped.
 */
export function parseDiscontinueSheet(values: readonly (readonly unknown[])[]): SheetRow[] {
  const header = (values[0] ?? []).map(norm)
  const at = (k: keyof typeof COLS) => {
    const i = header.findIndex(h => COLS[k][0].test(h))
    return i === -1 ? COLS[k][1] : i
  }
  const col = { type: at('type'), code: at('code'), variant: at('variant'), name: at('name'), colour: at('colour'), reason: at('reason'), approved: at('approved') }
  const seen = new Set<string>()
  const out: SheetRow[] = []
  values.forEach((r, i) => {
    if (i === 0) return
    const variantCode = colourCode(norm(r[col.variant]))
    if (!variantCode || seen.has(variantCode)) return
    seen.add(variantCode)
    out.push({
      row: i + 1,
      type: /colou?r/i.test(norm(r[col.type])) ? 'colour' : 'product',
      code: norm(r[col.code]).toUpperCase(),
      variantCode,
      name: norm(r[col.name]),
      colour: norm(r[col.colour]),
      reason: norm(r[col.reason]),
      approved: norm(r[col.approved]).toUpperCase() === 'TRUE',
    })
  })
  return out
}

export type SheetState = 'to-tag' | 'tagged' | 'not-approved' | 'not-found'

export interface SheetMatch extends SheetRow {
  state: SheetState
  products: { id: string; title: string; status: string | null; tagged: boolean }[]
}

/** Each sheet line against Shopify: found by colour code, never by name. Unapproved lines are shown, never tagged. */
export function matchSheet(rows: readonly SheetRow[], products: readonly FamilyProduct[], tagged: ReadonlySet<string>): SheetMatch[] {
  const bySku = new Map<string, FamilyProduct[]>()
  for (const p of products) for (const sku of p.colorSkus) bySku.set(sku, [...(bySku.get(sku) ?? []), p])
  return rows.map(row => {
    const found = [...new Map((bySku.get(row.variantCode) ?? []).map(p => [p.id, p])).values()]
    const hits = found.map(p => ({ id: p.id, title: p.title, status: p.status, tagged: tagged.has(p.id) }))
    const state: SheetState = !hits.length ? 'not-found' : !row.approved ? 'not-approved' : hits.every(h => h.tagged) ? 'tagged' : 'to-tag'
    return { ...row, state, products: hits }
  })
}

/** The products a bulk apply writes: approved, found, not tagged yet. */
export function sheetTargets(matches: readonly SheetMatch[], products: readonly FamilyProduct[]): FamilyProduct[] {
  const ids = new Set(matches.filter(m => m.state === 'to-tag').flatMap(m => m.products.filter(p => !p.tagged).map(p => p.id)))
  const out = new Map<string, FamilyProduct>()
  for (const p of products) if (ids.has(p.id) && !out.has(p.id)) out.set(p.id, p)
  return [...out.values()]
}

/**
 * "Product Discontinue" codes whose Shopify family has colours the sheet does
 * not list. The bulk apply leaves them alone (it tags the listed lines only);
 * the card's own Discontinue takes the whole code.
 */
export function sheetExtras(matches: readonly SheetMatch[], products: readonly FamilyProduct[]): Record<string, FamilyProduct[]> {
  const listed = new Set(matches.flatMap(m => m.products.map(p => p.id)))
  const codes = new Set(matches.filter(m => m.type === 'product' && m.approved && m.products.length).map(m => m.code))
  const out: Record<string, FamilyProduct[]> = {}
  for (const p of products) if (codes.has(p.code) && !listed.has(p.id)) (out[p.code] ??= []).push(p)
  return out
}

// ── Shopify ──────────────────────────────────────────────────────────────────

const hasTag = (tags: readonly string[]) => tags.some(t => t.trim().toLowerCase() === DISCONTINUED_TAG)

/**
 * Every product carrying the tag — one cheap search, for the board's badges.
 * Shopify's search index trails a tag write by a few seconds; anything that
 * decides a write uses taggedAmong() instead.
 */
export async function fetchDiscontinuedIds(client: ShopifyClient): Promise<Set<string>> {
  const ids = new Set<string>()
  let cursor: string | null = null
  for (;;) {
    const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: { id: string; tags: string[] }[] } } =
      await client.graphql(
        `query($a: String) { products(first: 250, after: $a, query: "tag:'${DISCONTINUED_TAG}'") { pageInfo { hasNextPage endCursor } nodes { id tags } } }`,
        { a: cursor })
    // Tag search is a prefix match — keep exact carriers only.
    for (const p of d.products.nodes) if (hasTag(p.tags)) ids.add(p.id)
    if (!d.products.pageInfo.hasNextPage) return ids
    cursor = d.products.pageInfo.endCursor
  }
}

/** Each product's full tag list as Shopify holds it now — read by id, so it is exact the moment after a write. */
export async function productTags(client: ShopifyClient, ids: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  const unique = [...new Set(ids)]
  for (let i = 0; i < unique.length; i += 250) {
    const d = await client.graphql<{ nodes: ({ id?: string; tags?: string[] } | null)[] }>(
      `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id tags } } }`, { ids: unique.slice(i, i + 250) })
    for (const n of d.nodes) if (n?.id) out.set(n.id, n.tags ?? [])
  }
  return out
}

/** Which of these products carry the tag right now. */
export async function taggedAmong(client: ShopifyClient, ids: readonly string[]): Promise<Set<string>> {
  const tags = await productTags(client, ids)
  return new Set([...tags].filter(([, t]) => hasTag(t)).map(([id]) => id))
}

/** product_master.discontinue_status (DAM database) for a tag list — same rule as its generated column. */
export const discontinueStatus = (tags: readonly string[]): 'discontinued' | 'continuing' => (hasTag(tags) ? 'discontinued' : 'continuing')

/** Adds or removes the tag on the plan's `write` products. Returns Shopify's own error lines. */
export async function applyDiscontinue(client: ShopifyClient, plan: DiscontinuePlan): Promise<string[]> {
  const ids = plan.products.filter(p => p.write).map(p => p.id)
  if (!ids.length) return []
  return retag(client, plan.action === 'discontinue' ? 'tagsAdd' : 'tagsRemove', ids, DISCONTINUED_TAG)
}

/** One history line per style code: "SDCP: Women Sage Green Cotton Pant, Women Salmon Pink Cotton Pant". */
export function planLines(plan: DiscontinuePlan): string[] {
  const byCode = new Map<string, string[]>()
  for (const p of plan.products) if (p.write) byCode.set(p.code, [...(byCode.get(p.code) ?? []), p.title])
  return [...byCode].map(([code, titles]) => `${code}: ${titles.join(', ')}`)
}
