import type { ShopifyClient } from '@/lib/shopify-client'
import { retryShopify5xx } from '@/lib/shopify-client'

/** Stock price drop (owner, 16 Dec 2026): "for all the product code like SDCP … set a cron that check every day and set the
 *  color price of any 2 product color with excessive stock than all other color of the product code reduce the price − ₹100".
 *
 *  Daily plan, per style code family (one card per colour product):
 *    - the family needs 3+ live colours;
 *    - colour stock = units in stock across its sizes; the family's typical stock = the median colour;
 *    - the top 2 colours get ₹100 off every size, only when each holds ≥ 1.5 × the median and ≥ 20 units ("clearly overstocked",
 *      owner's pick); a family with even stock gets no cut;
 *    - a colour that was cut and is no longer in its family's top 2 goes back to its saved price.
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
export const MF = { namespace: 'custom', key: 'stock_drop_base' } as const

export type Variant = { id: string; price: string; inventoryQuantity: number | null }
export type Product = {
  id: string; title: string; handle: string; tags: string[]; productType: string | null; onlineStoreUrl: string | null
  variants: { nodes: Variant[] }
  base: { value: string } | null
  pre: { value: string } | null
}
export type Action = 'cut' | 'restore' | 'keep' | 'hand-edited'
export type PriceChange = { id: string; from: number; to: number }
export type DropRow = {
  code: string; productId: string; title: string; handle: string
  units: number; median: number; ratio: number; colours: number
  action: Action; from: number; to: number; changes: PriceChange[]; base: Record<string, number>; note?: string
}
export type DropPlan = { builtAt: string; styles: number; checked: number; cut: number; restore: number; keep: number; flagged: number; rows: DropRow[] }

const SKIP = /combo|\bset\b|pick any|co-?ord|pack of|bundle|gift card/i
const code = (tags: string[]) => tags.filter(t => t.length >= 4 && t.length <= 6 && /^S[DMU][A-Z0-9]+$/.test(t)).sort()[0] ?? null
const units = (p: Product) => p.variants.nodes.reduce((s, v) => s + Math.max(0, v.inventoryQuantity ?? 0), 0)
const rupees = (s: string) => Math.round(Number(s))
const minPrice = (m: Record<string, number>) => Math.min(...Object.values(m))

export function skipReason(p: Product): string | null {
  if (!p.onlineStoreUrl) return 'not on the online store'
  if (SKIP.test(p.title) || SKIP.test(p.productType ?? '')) return 'combo / set / bundle'
  if (/-2$/.test(p.handle) || /\sAB$/.test(p.productType ?? '')) return 'A/B copy'
  if (p.pre?.value) return 'pre-launch price'
  if (!code(p.tags)) return 'no style code'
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
  const fams = new Map<string, Product[]>()
  for (const p of products) {
    if (skipReason(p)) continue
    const c = code(p.tags)!
    if (!fams.has(c)) fams.set(c, [])
    fams.get(c)!.push(p)
  }
  const rows: DropRow[] = []
  for (const [c, ps] of fams) {
    const stock = ps.map(p => ({ p, u: units(p) }))
    const med = median(stock.map(s => s.u))
    const picked = new Set(stock.length >= MIN_COLOURS
      ? stock.filter(s => s.u >= MIN_UNITS && s.u >= RATIO * med).sort((a, b) => b.u - a.u).slice(0, 2).map(s => s.p.id)
      : [])
    for (const { p, u } of stock) {
      const saved = savedBase(p)
      const current = Object.fromEntries(p.variants.nodes.map(v => [v.id, rupees(v.price)]))
      const base = saved ?? current
      const ratio = med > 0 ? Math.round((u / med) * 10) / 10 : 0
      const row = { code: c, productId: p.id, title: p.title, handle: p.handle, units: u, median: med, ratio, colours: stock.length, base }
      if (saved) {
        // currently cut: every variant must still sit at saved − CUT, else someone changed the price by hand
        const edited = p.variants.nodes.some(v => base[v.id] == null || current[v.id] !== base[v.id] - CUT)
        if (edited) { rows.push({ ...row, action: 'hand-edited', from: minPrice(current), to: minPrice(current), changes: [], note: 'Price changed by hand while cut: left as is. Clear custom.stock_drop_base to release it.' }); continue }
        if (picked.has(p.id)) { rows.push({ ...row, action: 'keep', from: minPrice(current), to: minPrice(current), changes: [] }); continue }
        rows.push({ ...row, action: 'restore', from: minPrice(current), to: minPrice(base),
          changes: p.variants.nodes.map(v => ({ id: v.id, from: current[v.id], to: base[v.id] })) })
        continue
      }
      if (!picked.has(p.id)) continue
      const changes = p.variants.nodes.map(v => ({ id: v.id, from: current[v.id], to: current[v.id] - CUT }))
      if (changes.some(ch => ch.to < PRICE_FLOOR)) { rows.push({ ...row, action: 'hand-edited', from: minPrice(current), to: minPrice(current), changes: [], note: `Price would drop under ₹${PRICE_FLOOR}: skipped.` }); continue }
      rows.push({ ...row, action: 'cut', from: minPrice(current), to: minPrice(current) - CUT, changes })
    }
  }
  rows.sort((a, b) => a.code.localeCompare(b.code) || b.units - a.units)
  const n = (a: Action) => rows.filter(r => r.action === a).length
  return { builtAt: now.toISOString(), styles: fams.size, checked: [...fams.values()].reduce((s, ps) => s + ps.length, 0),
    cut: n('cut'), restore: n('restore'), keep: n('keep'), flagged: n('hand-edited'), rows }
}

const PF = `id title handle tags productType onlineStoreUrl
  variants(first: 50) { nodes { id price inventoryQuantity } }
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
  return planFrom(await readProducts(client))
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
  const label: Record<Action, string> = { cut: '₹100 off', restore: 'Back to full price', keep: 'Stays ₹100 off', 'hand-edited': 'Left as is' }
  return [
    [`Built ${ist(plan.builtAt)} IST · mode: ${mode === 'auto' ? 'automatic' : 'preview (owner presses Apply)'} · ${plan.styles} styles, ${plan.checked} colours checked · ${plan.cut} to cut, ${plan.restore} to restore, ${plan.keep} staying cut, ${plan.flagged} flagged`],
    ['Style code', 'Colour product', 'Units in stock', 'Style median', '× median', 'Colours in style', 'Action', 'Price now', 'Price after', 'Status', 'Note', 'Product link'],
    ...plan.rows.map(r => [r.code, r.title, r.units, r.median, r.ratio, r.colours, label[r.action], r.from, r.to,
      status.get(r.productId) ?? (r.action === 'cut' || r.action === 'restore' ? (mode === 'auto' ? 'Pending' : 'Waiting for Apply') : '—'),
      r.note ?? '', `https://saadaa.in/products/${r.handle}`]),
    [''],
    ['HOW IT WORKS'],
    ['1. Every day the job groups live products by style code (e.g. SDCP); each colour product is one row.'],
    ['2. A style needs 3+ live colours. The top 2 colours by units get ₹100 off every size, only if each holds 1.5× the style\'s median colour and 20+ units.'],
    ['3. The price before the cut is saved on the product (custom.stock_drop_base). When a colour leaves the top 2, it goes back to that price.'],
    ['4. Compare-at (MRP) never changes. Pick Any, combos, sets, packs, bundles, A/B copies and pre-launch prices are skipped.'],
    ['5. A price changed by hand while cut is flagged, not overwritten.'],
  ]
}
