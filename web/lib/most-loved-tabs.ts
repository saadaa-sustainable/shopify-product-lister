/** Which products fill the MOST LOVED tabs — Top Rated / Best Sellers / Price Drop.
 *
 *  The storefront engine (snippets/behtar-cotton-launch-js.liquid and its siblings) holds a
 *  Storefront API token, which exposes stock and variants but never units sold. Two of the three
 *  rules need sales velocity, so the decision is made here — where the Admin token and ShopifyQL
 *  live — and written to `assets/saw-tabs.json`. The engine reads the answer and renders it.
 *
 *  Thresholds are the catalogue's own quartiles, not round numbers:
 *      units/day     p25 0.13   median 0.67   p75 2.50
 *      sell-through  p25 0.04   median 0.16   p75 0.34
 *
 *  A product lands in at most one tab — first match wins, Best -> Top -> Drop — so the three tabs
 *  never repeat each other. Airy Linen leads every tab it qualifies for.
 *
 *  Two rules that look like bugs and are not:
 *   - "Top Rated" selects slow movers. The tab means "good products that deserve a push"; low
 *     velocity is the proxy for needing one, not the pitch shown to the shopper.
 *   - Ratings are not a filter. 464 of 608 active products sit at 4.5+, so a rating floor separates
 *     almost nothing, and every new Airy Linen product has no reviews yet — a floor would exclude
 *     the exact products the tabs are meant to lead with.
 *
 *  The size-run rule stays strict on purpose: on a bad stock day a tab shows fewer cards rather
 *  than quietly lowering its bar.
 */

import type { ShopifyClient } from '@/lib/shopify-client'

export const TABS_FILE = 'assets/saw-tabs.json'

export const BEST_MIN_PER_DAY = 2.5
export const TOP_MAX_PER_DAY = 0.67
export const MIN_COMPLETE_COLOURS = 3
export const DROP_ST_LO = 0.04
export const DROP_ST_HI = 0.34
/** Each tab renders ~12 cards after one-per-style grouping, so a long tail is bytes nobody reads. */
export const PER_GENDER_CAP = 80

const AIRY_CODES = new Set([
  'SDAVSK', 'SDAVLK', 'SDAPSK', 'SDAPLK', 'SDAS', 'SDFSK', 'SDAWP', 'SDASP',
  'SDAFD', 'SDASK', 'SDAMK', 'SDAWC', 'SMFLK', 'SMANJ',
])

type Gender = 'women' | 'men'
type TabKey = 'best' | 'top' | 'drop'
const TAB_KEYS: TabKey[] = ['best', 'top', 'drop']

interface Row {
  handle: string
  title: string
  code: string
  gender: Gender
  perDay: number
  inv: number
  sellThrough: number
  sizes: number
  inStock: number
  coloursComplete: number
}

export interface TabsPayload {
  generatedAt: string
  rules: { bestMinPerDay: number; topMaxPerDay: number; minCompleteColours: number; dropSellThrough: [number, number] }
  best: Record<Gender, string[]>
  top: Record<Gender, string[]>
  drop: Record<Gender, string[]>
}

/** Units sold per product over the last 30 days. ShopifyQL is the only Admin surface that has it. */
async function salesLast30d(client: ShopifyClient): Promise<Map<string, number>> {
  const q = 'FROM sales SHOW net_items_sold GROUP BY product_id SINCE -30d UNTIL today LIMIT 1000'
  const d = await client.graphql<{
    shopifyqlQuery: { parseErrors: unknown[] | null; tableData: { rows: Record<string, string>[] } | null }
  }>(`query($q: String!) { shopifyqlQuery(query: $q) { parseErrors tableData { rows } } }`, { q })

  const errs = d.shopifyqlQuery?.parseErrors
  if (errs && errs.length) throw new Error(`ShopifyQL rejected the velocity query: ${JSON.stringify(errs)}`)

  const out = new Map<string, number>()
  // A row is an object keyed by column name, and product_id is the bare numeric id.
  for (const row of d.shopifyqlQuery?.tableData?.rows ?? []) {
    out.set(String(row.product_id), Number(row.net_items_sold) || 0)
  }
  if (!out.size) throw new Error('ShopifyQL returned no sales rows — refusing to classify every product as a non-seller')
  return out
}

interface RawProduct {
  id: string
  handle: string
  title: string
  totalInventory: number | null
  tags: string[]
  variants: { nodes: { availableForSale: boolean; inventoryQuantity: number | null; selectedOptions: { name: string; value: string }[] }[] }
}

async function catalogue(client: ShopifyClient): Promise<RawProduct[]> {
  const out: RawProduct[] = []
  let cursor: string | null = null
  for (;;) {
    const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: RawProduct[] } } =
      await client.graphql(
        `query($a: String) {
           products(first: 100, after: $a, query: "status:ACTIVE") {
             pageInfo { hasNextPage endCursor }
             nodes {
               id handle title totalInventory tags
               variants(first: 60) {
                 nodes { availableForSale inventoryQuantity selectedOptions { name value } }
               }
             }
           }
         }`, { a: cursor })
    out.push(...d.products.nodes)
    if (!d.products.pageInfo.hasNextPage) return out
    cursor = d.products.pageInfo.endCursor
  }
}

const round3 = (n: number) => Math.round(n * 1000) / 1000

function shape(products: RawProduct[], sold: Map<string, number>): Row[] {
  const rows: Row[] = products.map(p => {
    const sizes = new Set<string>()
    const avail = new Set<string>()
    for (const v of p.variants.nodes) {
      const opt = v.selectedOptions.find(o => ['size', 'sizes'].includes(o.name.trim().toLowerCase()))
      if (!opt) continue
      const sz = opt.value.trim().toUpperCase()
      sizes.add(sz)
      if (v.availableForSale && (v.inventoryQuantity ?? 0) > 0) avail.add(sz)
    }
    // Style code: the SD/SM/SU tag every product carries, e.g. SDAVSK.
    const code = p.tags.map(t => t.toUpperCase())
      .find(t => /^(SD|SM|SU)[A-Z0-9]*$/.test(t) && t.length <= 8) ?? ''
    const s30 = sold.get(p.id.split('/').pop() ?? '') ?? 0
    const inv = p.totalInventory ?? 0
    return {
      handle: p.handle,
      title: p.title,
      code,
      gender: p.tags.some(t => t.toLowerCase() === 'men') ? 'men' : 'women',
      perDay: round3(s30 / 30),
      inv,
      sellThrough: s30 + inv ? round3(s30 / (s30 + inv)) : 0,
      sizes: sizes.size,
      inStock: avail.size,
      coloursComplete: 0,
    }
  })

  // "Good colour availability" = how many colours of this style have a full size run.
  const byCode = new Map<string, Row[]>()
  for (const r of rows) {
    const list = byCode.get(r.code)
    if (list) list.push(r); else byCode.set(r.code, [r])
  }
  for (const r of rows) {
    r.coloursComplete = (byCode.get(r.code) ?? []).filter(x => x.sizes > 0 && x.inStock === x.sizes).length
  }
  return rows
}

function classify(rows: Row[]): Record<TabKey, Row[]> {
  const tabs: Record<TabKey, Row[]> = { best: [], top: [], drop: [] }
  for (const r of rows) {
    const full = r.sizes > 0 && r.inStock === r.sizes
    const coloursOk = r.coloursComplete >= MIN_COMPLETE_COLOURS
    if (full && coloursOk && r.perDay >= BEST_MIN_PER_DAY) tabs.best.push(r)
    else if (full && coloursOk && r.perDay > 0 && r.perDay <= TOP_MAX_PER_DAY) tabs.top.push(r)
    else if (r.inStock > 0 && r.inStock < r.sizes && r.sellThrough >= DROP_ST_LO && r.sellThrough <= DROP_ST_HI) tabs.drop.push(r)
  }
  // Airy Linen first in every tab; then Best Sellers by volume, the other two by stock depth.
  for (const key of TAB_KEYS) {
    const byVolume = key === 'best'
    tabs[key].sort((a, b) => {
      const airy = Number(!AIRY_CODES.has(a.code)) - Number(!AIRY_CODES.has(b.code))
      if (airy) return airy
      return byVolume ? b.perDay - a.perDay : b.inv - a.inv
    })
  }
  return tabs
}

export interface TabsResult {
  payload: TabsPayload
  body: string
  counts: Record<TabKey, { total: number; airy: number; women: number; men: number }>
  /** Non-empty means a product reached two tabs — the single-pass assignment is broken. */
  overlaps: string[]
}

/** Build the file. Pure read + compute; the caller decides whether to write it. */
export async function buildTabs(client: ShopifyClient): Promise<TabsResult> {
  const sold = await salesLast30d(client)
  const rows = shape(await catalogue(client), sold)
  const tabs = classify(rows)

  const payload = {
    generatedAt: new Date().toISOString(),
    rules: {
      bestMinPerDay: BEST_MIN_PER_DAY,
      topMaxPerDay: TOP_MAX_PER_DAY,
      minCompleteColours: MIN_COMPLETE_COLOURS,
      dropSellThrough: [DROP_ST_LO, DROP_ST_HI] as [number, number],
    },
  } as TabsPayload

  const counts = {} as TabsResult['counts']
  for (const key of TAB_KEYS) {
    const women = tabs[key].filter(r => r.gender === 'women').map(r => r.handle).slice(0, PER_GENDER_CAP)
    const men = tabs[key].filter(r => r.gender === 'men').map(r => r.handle).slice(0, PER_GENDER_CAP)
    payload[key] = { women, men }
    counts[key] = { total: tabs[key].length, airy: tabs[key].filter(r => AIRY_CODES.has(r.code)).length, women: women.length, men: men.length }
  }

  const flat = Object.fromEntries(TAB_KEYS.map(k => [k, new Set([...payload[k].women, ...payload[k].men])])) as Record<TabKey, Set<string>>
  const overlaps = [...flat.best].filter(h => flat.top.has(h) || flat.drop.has(h))
    .concat([...flat.top].filter(h => flat.drop.has(h)))

  return { payload, body: JSON.stringify(payload), counts, overlaps }
}
