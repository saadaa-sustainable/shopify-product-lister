import type { ShopifyClient } from '@/lib/shopify-client'
import type { ProductMasterRow } from '@/lib/master-hub'
import { retag } from '@/lib/broken-inventory'
import { isAbHidden } from '@/lib/ab-copy'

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

/** `within`, plus the step's name and milliseconds handed to `mark` for the route's one timing line. */
export const stepTimer = (mark: (step: string, ms: number) => void) => async <T>(step: string, ms: number, work: Promise<T>): Promise<T> => {
  const t = Date.now()
  try { return await within(step, ms, work) } finally { mark(step, Date.now() - t) }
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
const hasTag = (tags: readonly string[]) => tags.some(t => t.trim().toLowerCase() === DISCONTINUED_TAG)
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

/** 'to-untag' = not approved, yet its product carries the tag today: the sync takes the tag off. */
export type SheetState = 'to-tag' | 'tagged' | 'to-untag' | 'not-approved' | 'not-found'

export interface SheetMatch extends SheetRow {
  state: SheetState
  products: { id: string; title: string; status: string | null; tagged: boolean }[]
}

/**
 * Each sheet line against Shopify: found by colour code, never by name. Only an approved line tags.
 * An unapproved line whose product carries the tag loses it, unless another approved line names the
 * same product (one product can sell under two codes).
 */
export function matchSheet(rows: readonly SheetRow[], products: readonly FamilyProduct[], tagged: ReadonlySet<string>): SheetMatch[] {
  const bySku = new Map<string, FamilyProduct[]>()
  for (const p of products) for (const sku of p.colorSkus) bySku.set(sku, [...(bySku.get(sku) ?? []), p])
  const found = (row: SheetRow) => [...new Map((bySku.get(row.variantCode) ?? []).map(p => [p.id, p])).values()]
  const backed = new Set(rows.filter(r => r.approved).flatMap(r => found(r).map(p => p.id)))
  return rows.map(row => {
    const hits = found(row).map(p => ({ id: p.id, title: p.title, status: p.status, tagged: tagged.has(p.id) }))
    const state: SheetState = !hits.length ? 'not-found'
      : !row.approved ? (hits.some(h => h.tagged && !backed.has(h.id)) ? 'to-untag' : 'not-approved')
      : hits.every(h => h.tagged) ? 'tagged' : 'to-tag'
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

// ── Sheet sync: Shopify's tag follows the approved lines, both ways ──────────

/** What Shopify itself holds for a product, read by id (exact, unlike the search index). */
export interface ShopifyFacts {
  id: string
  title: string
  handle: string
  status: string | null
  productType: string
  tags: string[]
  /** Option names (Size, or Color + Size on a Pick Any product). */
  options: string[]
  skus: string[]
}

export type SyncExclusion = 'bundle' | 'ab-copy'

/**
 * Products the sheet never writes, in either direction. Pick Any / pack / combo "items" products hold
 * several colours behind a second option, so one colour's line cannot speak for them; an A/B copy
 * (ab-hide) shadows its original and is the owner's call. They are reported, not written.
 */
export function syncExclusion(p: Pick<ShopifyFacts, 'tags' | 'options' | 'productType'>): SyncExclusion | null {
  if (isAbHidden(p.tags)) return 'ab-copy'
  if (p.options.length > 1 || /pick any|pack of/i.test(p.productType) || p.tags.some(t => t.trim().toUpperCase() === 'COMBOPICKANY')) return 'bundle'
  return null
}

export interface SyncUntag extends FamilyProduct {
  /** On the sheet but not approved (blank or FALSE), or not on the sheet at all. */
  why: 'not-approved' | 'not-on-sheet'
}

export interface SheetSync {
  matches: SheetMatch[]
  /** Approved, found, not tagged yet. */
  tag: FamilyProduct[]
  /** Carries the tag with no approved line behind it. */
  untag: SyncUntag[]
  /** Seen on the sheet or carrying the tag, but never written (bundles, A/B copies). */
  excluded: { id: string; title: string; handle: string; status: string | null; why: SyncExclusion; tagged: boolean }[]
  /** Approved lines no Shopify product answers to. */
  notFound: SheetRow[]
}

/**
 * THE sheet rule (owner, 21 Dec 2026: "if its not approved by MT AK nothing should be marked as
 * discontinue"). Tag = every product of an approved line. Untag = every product that carries the tag
 * with no approved line behind it: blank or FALSE on the sheet, or not on the sheet at all.
 * `products` is the warehouse; `facts` is Shopify, read by id, for every product on the sheet plus
 * every product carrying the tag. The nightly cron and the Hub's sheet button both run this.
 */
export function planSheetSync(rows: readonly SheetRow[], products: readonly FamilyProduct[], facts: ReadonlyMap<string, ShopifyFacts>): SheetSync {
  const out = new Map([...facts.values()].flatMap(f => { const why = syncExclusion(f); return why ? [[f.id, why] as const] : [] }))
  const tagged = new Set([...facts.values()].filter(f => hasTag(f.tags)).map(f => f.id))
  // A product the warehouse lists but Shopify no longer has cannot be tagged: it is left out, so its line reads "not found".
  // Status is Shopify's own (read just now); the warehouse copy can trail it by a sync.
  const usable = products.filter(p => facts.has(p.id) && !out.has(p.id)).map(p => ({ ...p, status: facts.get(p.id)!.status }))
  // A tagged product the warehouse does not list is still judged by its own Shopify SKUs, so a late warehouse row never costs an approved product its tag.
  const known = new Set(usable.map(p => p.id))
  const codes = [...new Set(rows.map(r => r.code))].sort((a, b) => b.length - a.length)
  for (const f of facts.values()) {
    if (known.has(f.id) || out.has(f.id) || !tagged.has(f.id)) continue
    const colorSkus = [...new Set(f.skus.map(colourCode).filter(Boolean))]
    // ponytail: style code guessed as the sheet's code, else the SKU minus its two-letter colour; it only labels the report.
    const code = codes.find(c => colorSkus.some(s => s.startsWith(c))) ?? (colorSkus[0] ?? '').slice(0, -2)
    usable.push({ id: f.id, code, colorSkus, title: f.title, color: null, status: f.status })
  }

  const matches = matchSheet(rows, usable, tagged)
  const backed = new Set(matches.filter(m => m.approved).flatMap(m => m.products.map(p => p.id)))
  const listed = new Set(rows.map(r => r.variantCode))
  const untag = new Map<string, SyncUntag>()
  for (const p of usable) {
    if (!tagged.has(p.id) || backed.has(p.id) || untag.has(p.id)) continue
    const onSheet = usable.some(q => q.id === p.id && q.colorSkus.some(s => listed.has(s)))
    untag.set(p.id, { ...p, why: onSheet ? 'not-approved' : 'not-on-sheet' })
  }
  return {
    matches,
    tag: sheetTargets(matches, usable),
    untag: [...untag.values()],
    excluded: [...out].map(([id, why]) => { const f = facts.get(id)!; return { id, title: f.title, handle: f.handle, status: f.status, why, tagged: tagged.has(id) } }),
    notFound: matches.filter(m => m.approved && m.state === 'not-found').map(({ state: _s, products: _p, ...row }) => row),
  }
}

/** A run that would change more than this is treated as a broken read, not a decision. */
export const SYNC_MAX_UNTAG = 150
export const SYNC_MAX_TAG = 300

/** Why this sync must write nothing, or null when it may run. */
export function syncStop(rows: readonly SheetRow[], sync: Pick<SheetSync, 'tag' | 'untag'>): string | null {
  if (!rows.length) return 'The Production Sheet DISCONTINUE tab came back with no lines. Nothing was written.'
  if (!rows.some(r => r.approved)) return 'No line on the sheet reads as approved, so the "Final Approval of AK / MT" column may have moved. Nothing was written.'
  if (sync.untag.length > SYNC_MAX_UNTAG) return `The sheet would take the tag off ${sync.untag.length} products, more than the limit of ${SYNC_MAX_UNTAG}. Nothing was written.`
  if (sync.tag.length > SYNC_MAX_TAG) return `The sheet would tag ${sync.tag.length} products, more than the limit of ${SYNC_MAX_TAG}. Nothing was written.`
  return null
}

// ── Shopify ──────────────────────────────────────────────────────────────────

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

/** Tags, type, options and SKUs of each product as Shopify holds them now, read by id. A product Shopify no longer has is absent. */
export async function productFacts(client: ShopifyClient, ids: readonly string[]): Promise<Map<string, ShopifyFacts>> {
  type Node = { id?: string; title?: string; handle?: string; status?: string; productType?: string; tags?: string[]; options?: { name: string }[]; variants?: { nodes: { sku: string | null }[] } } | null
  const out = new Map<string, ShopifyFacts>()
  const unique = [...new Set(ids)]
  for (let i = 0; i < unique.length; i += 250) {
    // 100 variants cover every single-colour product; a bundle with more is excluded by its options before its SKUs are read.
    const d = await client.graphql<{ nodes: Node[] }>(
      `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id title handle status productType tags options { name } variants(first: 100) { nodes { sku } } } } }`,
      { ids: unique.slice(i, i + 250) })
    for (const n of d.nodes) {
      if (!n?.id) continue
      out.set(n.id, {
        id: n.id, title: n.title ?? '', handle: n.handle ?? '', status: n.status ?? null, productType: n.productType ?? '', tags: n.tags ?? [],
        options: (n.options ?? []).map(o => o.name), skus: (n.variants?.nodes ?? []).flatMap(v => (v.sku ? [v.sku] : [])),
      })
    }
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
