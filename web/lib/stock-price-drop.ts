import type { ShopifyClient } from '@/lib/shopify-client'
import { retryShopify5xx } from '@/lib/shopify-client'
import { completeSales } from '@/lib/reco-score'

/** Stock price drop (owner, 16 Dec 2026): "for all the product code like SDCP … set a cron that check every day and set the
 *  color price of any 2 product color with excessive stock than all other color of the product code reduce the price − ₹100".
 *
 *  Daily plan, per style code family (one card per colour product):
 *    - the family needs 3+ live colours;
 *    - colour stock = units in stock across its sizes; the family's typical stock = the median colour;
 *    - the top 2 colours get ₹100 off every size, only when each holds ≥ 1.5 × the median and ≥ 20 units ("clearly overstocked",
 *      owner's pick); a family with even stock gets no cut;
 *    - a colour that was cut and is no longer in its family's top 2 goes back to its saved price.
 *    - 23 Dec 2026: no cut for product codes under 50 days of stock, pure linen, or anything above ₹2,000; a cut that would
 *      land on ₹1,000–1,099 goes to ₹999. A colour that is cut when one of these starts to apply goes back to full price.
 *  The price before the cut is saved per variant in the product metafield custom.stock_drop_base (json) — that is also how the
 *  job knows a colour is currently cut. Compare-at (MRP) is never touched. A price changed by hand while cut is flagged, not
 *  overwritten. Skipped: unpublished, Pick Any / combos / sets / co-ords / packs / bundles, A/B "-2" copies, pre-launch priced,
 *  no style code. Go-live is "preview first, owner presses Apply" (job state mode = 'preview' | 'auto'). */

export const JOB_KEY = 'stock-price-drop'
export const CUT = 100
export const MIN_COLOURS = 3
export const RATIO = 1.5
export const MIN_UNITS = 20
export const PRICE_FLOOR = 199
/** Owner, 16 Dec 2026: "anything below 599 dont include in this" — products priced under this are left out of the plan and the report. */
export const MIN_PRICE = 599
/** Owner, 23 Dec 2026: "exclude profitable categories with low days-on-hand … where the product code DOH is less than 50 days". */
export const MIN_DOH = 50
/** Owner, 23 Dec 2026: "exclude pure linen and super-premium products (>₹2,000 price point)". */
export const MAX_PRICE = 2000
/** Style codes the owner has taken out of the price drop; they always keep full price. SDAWC: owner, 23 Dec 2026 ("remove SDAWC"). */
export const NO_CUT_CODES: readonly string[] = ['SDAWC']
export const NO_CUT_REASON = 'Taken out by the team'
const PURE_LINEN = /pure\s+linen|100%.*linen/i
export const MF = { namespace: 'custom', key: 'stock_drop_base' } as const

export type Variant = { id: string; price: string; inventoryQuantity: number | null; sku?: string | null }
export type Product = {
  id: string; title: string; handle: string; tags: string[]; productType: string | null; onlineStoreUrl: string | null
  variants: { nodes: Variant[] }
  base: { value: string } | null
  pre: { value: string } | null
  /** net units sold in the last 90 complete IST days (ShopifyQL, same source as reco-score); set by buildPlan */
  sold90?: number
}
export type Action = 'cut' | 'restore' | 'keep' | 'hand-edited'
export type PriceChange = { id: string; from: number; to: number }
export type DropRow = {
  code: string; productId: string; title: string; handle: string
  units: number; median: number; ratio: number; colours: number
  sizes?: number; sizesInStock?: number; sold90?: number
  action: Action; from: number; to: number; changes: PriceChange[]; base: Record<string, number>; note?: string
  /** rupees off the full price while cut (100, or 101–200 when the price is taken to ₹999); style days of stock */
  off?: number; styleDoh?: number | null
}
/** One line per live colour of every style: the clearance report (Excel export + Supabase table stock_price_drop_colours).
 *  A colour "matches" when all three hold: high inventory (>= 1.5 x the style's median colour and 20+ units), 100% in-stock rate
 *  (every size has stock) and low sales (sold in 90 days <= the style's median colour). top2 = the 2 matching colours with most units. */
export type ColourRow = {
  code: string; variantCode: string; productId: string; title: string; handle: string; colours: number
  units: number; sizes: number; sizesInStock: number; inStockRate: number; sold90: number
  medianUnits: number; medianSold90: number; coverDays: number | null
  highStock: boolean; fullSizes: boolean; lowSales: boolean; match: boolean; top2: boolean
  action: Action | 'none'; price: number
  styleDoh?: number | null; leftOut?: string | null
}
/** A colour that meets all 3 stock conditions but is left out by the 23 Dec 2026 rules (shown on the page, never cut). */
export type LeftOut = { code: string; productId: string; title: string; handle: string; units: number; price: number; reason: string; /** products that share this colour's stock */ products?: number }
export type DropPlan = { builtAt: string; styles: number; checked: number; cut: number; restore: number; keep: number; flagged: number; matched?: number; rows: DropRow[]; report?: ColourRow[]; leftOut?: LeftOut[] }

const SKIP = /combo|\bset\b|pick any|co-?ord|pack of|bundle|gift card/i
const code = (tags: string[]) => tags.filter(t => t.length >= 4 && t.length <= 6 && /^S[DMU][A-Z0-9]+$/.test(t)).sort()[0] ?? null
const colourCode = (p: Product) => (p.variants.nodes.map(v => v.sku ?? '').find(Boolean) ?? '').split(/[_-]/)[0]
const units = (p: Product) => p.variants.nodes.reduce((s, v) => s + Math.max(0, v.inventoryQuantity ?? 0), 0)
const rupees = (s: string) => Math.round(Number(s))
const minPrice = (m: Record<string, number>) => Math.min(...Object.values(m))

/** Price after the cut. ₹100 off, and when that would land on ₹1,000–1,099 it goes to ₹999 so the price has 3 digits
 *  (owner, 23 Dec 2026: "if the product is 1199 so instead of 1099 it should 200 less 999"). ₹1,299 stays ₹1,199. */
export function cutPrice(full: number): number {
  const to = full - CUT
  return to >= 1000 && to < 1100 ? 999 : to
}

/** Days of stock of a whole product code at its 90-day sales rate; null when nothing sold (never "low"). */
export function daysOnHand(unitsInStock: number, sold90: number): number | null {
  return sold90 > 0 ? Math.floor(unitsInStock / (sold90 / 90)) : null
}

/** Units of a product code, each colour counted once: unisex styles list the same stock on Men, Women and Unisex products
 *  (same colour code, same units), and adding those up would make the days of stock 2–3× too high. */
export function styleUnits(rows: { colour: string; units: number }[]): number {
  const by = new Map<string, number>()
  for (const r of rows) by.set(r.colour, Math.max(by.get(r.colour) ?? 0, r.units))
  return [...by.values()].reduce((a, b) => a + b, 0)
}

/** Styles that sell the same stock under different style tags count as one product code: the Nehru, Bandhgala and Modi jackets all
 *  carry SMANJ colour codes. Joined under the tag the colour codes start with. */
export function joinSharedStyles(fams: Map<string, Product[]>): Map<string, Product[]> {
  const parent = new Map([...fams.keys()].map(c => [c, c]))
  const root = (c: string): string => (parent.get(c) === c ? c : root(parent.get(c)!))
  const seen = new Map<string, string>()   // colour code -> style tag it was first seen under
  for (const [c, ps] of fams) for (const p of ps) {
    const col = colourCode(p)
    if (!col) continue
    const first = seen.get(col)
    if (first) parent.set(root(c), root(first)); else seen.set(col, c)
  }
  const sets = new Map<string, string[]>()
  for (const c of fams.keys()) sets.set(root(c), [...(sets.get(root(c)) ?? []), c])
  const out = new Map<string, Product[]>()
  for (const codes of sets.values()) {
    const ps = codes.flatMap(c => fams.get(c)!)
    const home = codes.length === 1 ? codes[0] : codes.sort().find(c => ps.some(p => colourCode(p).startsWith(c))) ?? codes[0]
    out.set(home, ps)
  }
  return out
}

/** Why a colour gets no cut even when it meets the 3 stock conditions; null = it can be cut. */
export function leftOutReason(o: { code?: string; title: string; productType?: string | null; price: number; styleDoh: number | null }): string | null {
  if (o.code && NO_CUT_CODES.includes(o.code)) return NO_CUT_REASON
  if (PURE_LINEN.test(o.title) || PURE_LINEN.test(o.productType ?? '')) return 'Pure linen'
  if (o.price > MAX_PRICE) return `Above ₹${MAX_PRICE.toLocaleString('en-IN')}`
  if (o.styleDoh != null && o.styleDoh < MIN_DOH) return `Style has ${o.styleDoh} days of stock (under ${MIN_DOH})`
  return null
}

/** Lowest size price before any cut: the saved base while a colour is cut, so a ₹599 colour cut to ₹499 is not dropped mid-cut. */
function fullPrice(p: Product): number {
  const base = p.base?.value ? (() => { try { return Object.values(JSON.parse(p.base!.value) as Record<string, number>) } catch { return [] } })() : []
  const prices = base.length ? base : p.variants.nodes.map(v => Math.round(Number(v.price)))
  return prices.length ? Math.min(...prices) : 0
}

export function skipReason(p: Product): string | null {
  if (!p.onlineStoreUrl) return 'not on the online store'
  if (SKIP.test(p.title) || SKIP.test(p.productType ?? '')) return 'combo / set / bundle'
  if (/-2$/.test(p.handle) || /\sAB$/.test(p.productType ?? '')) return 'A/B copy'
  if (p.pre?.value) return 'pre-launch price'
  if (!code(p.tags)) return 'no style code'
  if (fullPrice(p) < MIN_PRICE) return `priced under ₹${MIN_PRICE}`
  return null
}

export function savedBase(p: Product): Record<string, number> | null {
  if (!p.base?.value) return null
  try {
    const v = JSON.parse(p.base.value) as Record<string, number>
    return v && typeof v === 'object' && Object.keys(v).length ? v : null
  } catch { return null }
}

export function median(xs: number[]): number {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Pure planner — tested in lib/__tests__/stock-price-drop.test.ts. */
export function planFrom(products: Product[], now = new Date()): DropPlan {
  const byTag = new Map<string, Product[]>()
  for (const p of products) {
    if (skipReason(p)) continue
    const c = code(p.tags)!
    if (!byTag.has(c)) byTag.set(c, [])
    byTag.get(c)!.push(p)
  }
  const fams = joinSharedStyles(byTag)
  const rows: DropRow[] = []
  const report: ColourRow[] = []
  const leftOut: LeftOut[] = []
  for (const [c, ps] of fams) {
    const stock = ps.map(p => {
      const v = p.variants.nodes
      return { p, col: colourCode(p) || p.id, u: units(p), sizes: v.length, inStock: v.filter(x => (x.inventoryQuantity ?? 0) > 0).length, sold: Math.max(0, p.sold90 ?? 0) }
    })
    // one entry per real colour: products that share a colour code share one stock, so stock counts once and their sales add up
    const byColour = new Map<string, typeof stock>()
    for (const s of stock) byColour.set(s.col, [...(byColour.get(s.col) ?? []), s])
    const colours = [...byColour.values()].map(list => ({ list, u: Math.max(...list.map(s => s.u)), sold: list.reduce((n, s) => n + s.sold, 0), full: list.every(s => s.sizes > 0 && s.inStock === s.sizes) }))
    const med = median(colours.map(c => c.u))
    const medSold = median(colours.map(c => c.sold))
    const styleDoh = daysOnHand(styleUnits(stock.map(s => ({ colour: s.col, units: s.u }))), stock.reduce((n, s) => n + s.sold, 0))
    const flags = new Map(colours.flatMap(k => {
      const highStock = k.u >= MIN_UNITS && k.u >= RATIO * med
      const lowSales = k.sold <= medSold
      const out = k.list.map(s => leftOutReason({ code: c, title: s.p.title, productType: s.p.productType, price: fullPrice(s.p), styleDoh })).find(Boolean) ?? null
      const all3 = colours.length >= MIN_COLOURS && highStock && k.full && lowSales
      const p = k.list[0].p
      if (all3 && out) leftOut.push({ code: c, productId: p.id, title: p.title, handle: p.handle, units: k.u, price: fullPrice(p), reason: out, ...(k.list.length > 1 ? { products: k.list.length } : {}) })
      return k.list.map(s => [s.p.id, { highStock, fullSizes: k.full, lowSales, match: all3 && !out, leftOut: out }] as const)
    }))
    // the top 2 are two different colours; every product of a picked colour gets the cut, so the same garment never has two prices
    const picked = new Set(colours.filter(k => flags.get(k.list[0].p.id)!.match).sort((a, b) => b.u - a.u).slice(0, 2).flatMap(k => k.list.map(s => s.p.id)))
    const colourSold = new Map(colours.flatMap(k => k.list.map(s => [s.p.id, k.sold] as const)))
    const before = rows.length
    for (const { p, u } of stock) {
      const saved = savedBase(p)
      const current = Object.fromEntries(p.variants.nodes.map(v => [v.id, rupees(v.price)]))
      const base = saved ?? current
      const ratio = med > 0 ? Math.round((u / med) * 10) / 10 : 0
      const st = stock.find(s => s.p.id === p.id)!
      const row = { code: c, productId: p.id, title: p.title, handle: p.handle, units: u, median: med, ratio, colours: colours.length, base, sizes: st.sizes, sizesInStock: st.inStock, sold90: colourSold.get(p.id)!, styleDoh }
      const off = minPrice(base) - cutPrice(minPrice(base))
      if (saved) {
        // currently cut: every variant must still sit at its cut price, else someone changed the price by hand
        // (saved − CUT is also ours: cuts applied before the ₹999 rule of 23 Dec 2026)
        const edited = p.variants.nodes.some(v => base[v.id] == null || (current[v.id] !== cutPrice(base[v.id]) && current[v.id] !== base[v.id] - CUT))
        if (edited) { rows.push({ ...row, action: 'hand-edited', from: minPrice(current), to: minPrice(current), changes: [], note: 'Price changed by hand while cut: left as is. Clear custom.stock_drop_base to release it.' }); continue }
        if (picked.has(p.id)) {
          const lower = p.variants.nodes.filter(v => current[v.id] !== cutPrice(base[v.id])).map(v => ({ id: v.id, from: current[v.id], to: cutPrice(base[v.id]) }))
          if (lower.length) rows.push({ ...row, off, action: 'cut', from: minPrice(current), to: cutPrice(minPrice(base)), changes: lower })
          else rows.push({ ...row, off, action: 'keep', from: minPrice(current), to: minPrice(current), changes: [] })
          continue
        }
        rows.push({ ...row, action: 'restore', from: minPrice(current), to: minPrice(base),
          changes: p.variants.nodes.map(v => ({ id: v.id, from: current[v.id], to: base[v.id] })) })
        continue
      }
      if (!picked.has(p.id)) continue
      const changes = p.variants.nodes.map(v => ({ id: v.id, from: current[v.id], to: cutPrice(current[v.id]) }))
      if (changes.some(ch => ch.to < PRICE_FLOOR)) { rows.push({ ...row, action: 'hand-edited', from: minPrice(current), to: minPrice(current), changes: [], note: `Price would drop under ₹${PRICE_FLOOR}: skipped.` }); continue }
      rows.push({ ...row, off, action: 'cut', from: minPrice(current), to: cutPrice(minPrice(current)), changes })
    }
    const acted = new Map(rows.slice(before).map(r => [r.productId, r.action]))
    for (const s of stock) {
      const f = flags.get(s.p.id)!
      report.push({ code: c, variantCode: colourCode(s.p) || c, productId: s.p.id, title: s.p.title, handle: s.p.handle, colours: colours.length,
        units: s.u, sizes: s.sizes, sizesInStock: s.inStock, inStockRate: s.sizes ? Math.round((s.inStock / s.sizes) * 100) : 0, sold90: s.sold,
        medianUnits: med, medianSold90: medSold, coverDays: colourSold.get(s.p.id)! > 0 ? Math.round(s.u / (colourSold.get(s.p.id)! / 90)) : null,
        ...f, styleDoh, top2: picked.has(s.p.id), action: acted.get(s.p.id) ?? 'none',
        price: s.p.variants.nodes.length ? Math.min(...s.p.variants.nodes.map(v => rupees(v.price))) : 0 })
    }
  }
  rows.sort((a, b) => a.code.localeCompare(b.code) || b.units - a.units)
  report.sort((a, b) => a.code.localeCompare(b.code) || Number(b.top2) - Number(a.top2) || Number(b.match) - Number(a.match) || b.units - a.units)
  const n = (a: Action) => rows.filter(r => r.action === a).length
  return { builtAt: now.toISOString(), styles: fams.size, checked: [...fams.values()].reduce((s, ps) => s + ps.length, 0),
    cut: n('cut'), restore: n('restore'), keep: n('keep'), flagged: n('hand-edited'), matched: report.filter(r => r.match).length, rows, report,
    leftOut: leftOut.sort((a, b) => a.reason.localeCompare(b.reason) || a.code.localeCompare(b.code) || b.units - a.units) }
}

const PF = `id title handle tags productType onlineStoreUrl
  variants(first: 50) { nodes { id price inventoryQuantity sku } }
  base: metafield(namespace: "${MF.namespace}", key: "${MF.key}") { value }
  pre: metafield(namespace: "custom", key: "prelaunch_price") { value }`

export async function readProducts(client: ShopifyClient): Promise<Product[]> {
  const out: Product[] = []
  let cursor: string | null = null
  for (;;) {
    type Page = { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: Product[] } }
    const d: Page = await retryShopify5xx(() => client.graphql<Page>(
      `query($c: String) { products(first: 100, after: $c, query: "status:active") { pageInfo { hasNextPage endCursor } nodes { ${PF} } } }`, { c: cursor }))
    out.push(...d.products.nodes)
    if (!d.products.pageInfo.hasNextPage) return out
    cursor = d.products.pageInfo.endCursor
  }
}

export async function buildPlan(client: ShopifyClient): Promise<DropPlan> {
  // sales first: if the 90-day sales read is incomplete it throws, and no plan is built on half data
  const [sold, products] = [await completeSales(client), await readProducts(client)]
  for (const p of products) p.sold90 = sold.get(p.id.split('/').pop()!) ?? 0
  return planFrom(products)
}

export type ApplyResult = { productId: string; code: string; title: string; handle?: string; action: Action; ok: boolean; error?: string; from: number; to: number }

type Errs = { userErrors: { message: string }[] }
async function setPrices(client: ShopifyClient, productId: string, changes: PriceChange[]) {
  const r = await retryShopify5xx(() => client.graphql<{ productVariantsBulkUpdate: Errs }>(
    'mutation($p: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkUpdate(productId: $p, variants: $v) { userErrors { message } } }',
    { p: productId, v: changes.map(c => ({ id: c.id, price: String(c.to) })) }))
  const e = r.productVariantsBulkUpdate.userErrors
  if (e.length) throw new Error(e.map(x => x.message).join('; '))
}

/** Applies a plan's cut / restore rows. Cut: save the base first, then lower the price. Restore: put the price back, then clear the base.
 *  Each product is verified by reading its prices back. Returns one result per changed product. */
export async function applyPlan(client: ShopifyClient, plan: DropPlan): Promise<ApplyResult[]> {
  const results: ApplyResult[] = []
  for (const r of plan.rows) {
    if (r.action !== 'cut' && r.action !== 'restore') continue
    const res: ApplyResult = { productId: r.productId, code: r.code, title: r.title, handle: r.handle, action: r.action, ok: false, from: r.from, to: r.to }
    try {
      if (r.action === 'cut') {
        const m = await retryShopify5xx(() => client.graphql<{ metafieldsSet: Errs }>(
          'mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }',
          { m: [{ ownerId: r.productId, namespace: MF.namespace, key: MF.key, type: 'json', value: JSON.stringify(r.base) }] }))
        if (m.metafieldsSet.userErrors.length) throw new Error(m.metafieldsSet.userErrors.map(x => x.message).join('; '))
        await setPrices(client, r.productId, r.changes)
      } else {
        await setPrices(client, r.productId, r.changes)
        const d = await retryShopify5xx(() => client.graphql<{ metafieldsDelete: Errs }>(
          'mutation($m: [MetafieldIdentifierInput!]!) { metafieldsDelete(metafields: $m) { userErrors { message } } }',
          { m: [{ ownerId: r.productId, namespace: MF.namespace, key: MF.key }] }))
        if (d.metafieldsDelete.userErrors.length) throw new Error(d.metafieldsDelete.userErrors.map(x => x.message).join('; '))
      }
      const back = await retryShopify5xx(() => client.graphql<{ product: { variants: { nodes: Variant[] } } | null }>(
        'query($id: ID!) { product(id: $id) { variants(first: 50) { nodes { id price inventoryQuantity } } } }', { id: r.productId }))
      const now = new Map((back.product?.variants.nodes ?? []).map(v => [v.id, rupees(v.price)]))
      res.ok = r.changes.every(c => now.get(c.id) === c.to)
      if (!res.ok) res.error = 'Readback did not match the planned prices'
    } catch (e) {
      res.error = e instanceof Error ? e.message : String(e)
    }
    results.push(res)
  }
  return results
}

/** Sheet rows for the "Stock price drop (daily)" tab. */
export function sheetRows(plan: DropPlan, mode: string, applied?: ApplyResult[]): (string | number)[][] {
  const ist = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
  const status = new Map((applied ?? []).map(a => [a.productId, a.ok ? 'Applied' : `Failed: ${a.error ?? ''}`]))
  const label = (r: DropRow) => ({ cut: `₹${r.off ?? CUT} off`, restore: 'Back to full price', keep: `Stays ₹${r.off ?? CUT} off`, 'hand-edited': 'Left as is' })[r.action]
  return [
    [`Built ${ist(plan.builtAt)} IST · mode: ${mode === 'auto' ? 'automatic' : 'preview (owner presses Apply)'} · ${plan.styles} styles, ${plan.checked} colours checked · ${plan.cut} to cut, ${plan.restore} to restore, ${plan.keep} staying cut, ${plan.flagged} flagged`],
    ['Style code', 'Colour product', 'Units in stock', 'Style median', '× median', 'Colours in style', 'Action', 'Price now', 'Price after', 'Status', 'Note', 'Product link'],
    ...plan.rows.map(r => [r.code, r.title, r.units, r.median, r.ratio, r.colours, label(r), r.from, r.to,
      status.get(r.productId) ?? (r.action === 'cut' || r.action === 'restore' ? (mode === 'auto' ? 'Pending' : 'Waiting for Apply') : '—'),
      r.note ?? '', `https://saadaa.in/products/${r.handle}`]),
    [''],
    ['HOW IT WORKS'],
    ['1. Every day the job groups live products by style code (e.g. SDCP); each colour product is one row.'],
    ['2. A style needs 3+ live colours. A colour qualifies when all 3 hold: 1.5× the style\'s median colour and 20+ units, every size in stock, and 90-day sales at or below the style\'s median colour. The top 2 qualifying colours by units get ₹100 off every size. When that would land on ₹1,000–1,099 the price goes to ₹999 (₹1,199 → ₹999).'],
    ['   Left out: product codes with under 50 days of stock (style stock ÷ daily sales of the last 90 days), pure linen, products above ₹2,000, and style codes taken out by the team (' + NO_CUT_CODES.join(', ') + ').'],
    ['   Same stock on more than one product (Men, Women and Unisex; Nehru, Bandhgala and Modi jackets): counted as one colour with its sales added up, and all those products get the same price.'],
    ['3. The price before the cut is saved on the product (custom.stock_drop_base). When a colour leaves the top 2, it goes back to that price.'],
    ['4. Compare-at (MRP) never changes. Products priced under ₹599, Pick Any, combos, sets, packs, bundles, A/B copies and pre-launch prices are skipped.'],
    ['5. A price changed by hand while cut is flagged, not overwritten.'],
  ]
}
