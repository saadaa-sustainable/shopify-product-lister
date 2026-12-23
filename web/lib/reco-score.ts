import type { ShopifyClient } from '@/lib/shopify-client'
import { retryShopify5xx } from '@/lib/shopify-client'
import { salesLast30d } from '@/lib/sales-30d'
import { loadCredentials } from '@/lib/change-log'

/** Collection sorting (Prakash / Mahesh / AK rule, owner-approved 27 Nov 2026). Port of the theme repo's
 *  scripts/reco_build.py, run hourly. For every collection on the new collection template (+ ncp-style-tabs-v2):
 *    custom.more_products  "More <Kind>": every OTHER style of the same kind + gender, one card per style
 *    custom.pair_products  "Pair It With · More Bottoms / More Tops": the opposite kind, same order
 *    custom.fbt_products   Bought Together keeps its members, re-ordered by the same rule
 *    custom.reco_score     (product) 1,000,000 if >=50% of sizes in stock, + 90-day units (main grid colour order)
 *  More/Pair: total net sales then positive stock, same keys for available colours.
 *  custom.rank90 (shop): normalized sales and stock for all active products, including sets.
 *  FBT and reco_score retain their legacy scoring.
 *  Collections spanning more than one kind (campaign / fabric pages) get no list. Jackets show More Kurtas. */

const TEMPLATES = new Set(['new-collection-template', 'ncp-style-tabs-v2'])
export const SORT_SHEET_ID = '13c-z_C_1xf2xqiNW8pSDoTnU4z3t6pi7VBoygYIVj3Y'
export const SORT_TAB = 'Collection Sorting (hourly)'
export const LOG_TAB = 'Collection Sorting – run log'
const RULE = [
  "HOW THE ORDER IS MADE (core logic)",
  "1. Scope: active products only. Skipped: combos, sets, co-ords, Pick Any, packs, bundles, \"-2\" twins, products with no style code.",
  "2. Style = gender + kind + style code (e.g. Women · Bottoms · SDAWP). All colours of a style are one card.",
  "3. Kind: from product type (kurta, sweat/hoodie=Winter, t-shirt/polo, shirt, dress, pant/palazzo/short/trouser/chino/jogger=Bottoms, jacket/waistcoat=Jackets shown as Kurtas, top/blouse/camisole/crop=Tops).",
  "4. Which styles are listed: same kind + same gender as the collection, minus styles already on the collection. Collections with both genders list both. Mixed-kind collections (campaign, fabric, offer pages) get no list and keep the old Similar Styles.",
  "5. More and Pair: highest family net units first, then total positive stock.",
  "6. Colour order inside a style: every size in stock first, then more than half of the sizes, then broken sizes; in each group highest net units first, then positive stock.",
  "7. Style with zero sizes in stock is dropped from the list.",
  "8. Pair It With: opposite kind. Bottoms collections pair with Tops (Kurtas, Shirts, Tops, T-shirts). Tops, Shirts, Kurtas, T-shirts and Winter pair with Bottoms. Dresses get no pair block.",
  "9. Bought Together: members kept, only re-ordered by legacy stock band, good-stock colours and sales.",
  "10. Product score (reco_score): 1,000,000 if 50%+ sizes in stock, plus units sold in 90 days. Drives main grid colour order.",
  "11. More and Pair: 90 complete IST days through yesterday. Shop rank90 covers all active products, normalized per column.",
  "12. Refresh: hourly from Product Lister (job reco-score). Metafields update only when a value changed."
]

type Variant = { inventoryQuantity: number | null }
type Product = { id: string; title: string; handle: string; tags: string[]; productType: string | null; onlineStoreUrl: string | null; variants: { nodes: Variant[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } }
type Coll = { id: string; handle: string; title: string; templateSuffix: string | null }
type Key = [number, number, number]
type Stat = { code: string; type: string; card: string; instock: number; good: number; colours: number; sold90: number }
export type RecoRow = {
  id: string; handle: string; title: string; own: string; products: number
  fbt: string[]; fbtChanged: boolean; skip?: string
  kind?: string; gender?: string; more?: string[]; stats?: Stat[]
  pair?: string[]; pairLabel?: string; pairStats?: Stat[]
}

const PF = 'id title handle tags productType onlineStoreUrl variants(first:15){pageInfo{hasNextPage endCursor} nodes{inventoryQuantity}}'
const KINDS: [string, RegExp][] = [['Kurtas', /kurta/], ['Winter', /sweat|hoodie/], ['T-shirts', /t-?shirt|polo/], ['Shirts', /shirt/],
  ['Dresses', /dress/], ['Bottoms', /pant|palazzo|short|trouser|chino|jogger/], ['Jackets', /jacket|waist ?coat/], ['Tops', /top|blouse|camisole|crop/]]
const TOPS = new Set(['Kurtas', 'Shirts', 'Tops', 'T-shirts'])

const code = (tags: string[]) => tags.find(t => t.length >= 4 && t.length <= 6 && ['SD', 'SM', 'SU'].includes(t.slice(0, 2)) && t === t.toUpperCase()) ?? null
const kind = (p: Product) => { const t = (p.productType ?? '').toLowerCase(); return KINDS.find(([, rx]) => rx.test(t))?.[0] ?? null }
const gender = (p: Product) => p.title.startsWith('Men ') ? 'Men' : p.title.startsWith('Women ') ? 'Women' : 'Unisex'
const bad = (p: Product) => !p.onlineStoreUrl || /combo|\bset\b|pick any|co-?ord|pack of|bundle/i.test(p.title)
  || p.handle.endsWith('-2') || /\s2$/.test(p.productType ?? '') || !code(p.tags)
const qty = (v: Variant) => v.inventoryQuantity ?? 0
const ratio = (p: Product) => { const v = p.variants.nodes; return v.length ? v.filter(x => qty(x) > 0).length / v.length : 0 }
const good = (p: Product) => { const v = p.variants.nodes; return v.length > 0 && ratio(p) >= 0.5 && v.reduce((s, x) => s + Math.max(0, qty(x)), 0) / v.length >= 5 }
/** [90-day net units, positive stock, size band]. Band (owner, 23 Dec 2026): 2 = every size in stock, 1 = more than half, 0 = broken sizes. */
type Rank90 = Record<string, [number, number, number]>

// ShopifyQL calendar dates use the shop timezone. Pin both ends before fetching any pages.
export async function completeSales(client: ShopifyClient) {
  const istNow = Date.now() + 330 * 60_000
  const day = (ago: number) => new Date(istNow - ago * 86_400_000).toISOString().slice(0, 10)
  const q = `FROM sales SHOW net_items_sold GROUP BY product_id SINCE ${day(90)} UNTIL ${day(1)} LIMIT 10000`
  const { shop, shopifyqlQuery } = await retryShopify5xx(() => client.graphql<{
    shop: { ianaTimezone: string }
    shopifyqlQuery: { parseErrors: unknown[] | null; tableData: { rows: { product_id: string; net_items_sold: string }[] } | null }
  }>('query($q:String!){shop{ianaTimezone} shopifyqlQuery(query:$q){parseErrors tableData{rows}}}', { q }))
  const rows = shopifyqlQuery.tableData?.rows
  if (!['Asia/Kolkata', 'Asia/Calcutta'].includes(shop.ianaTimezone) || shopifyqlQuery.parseErrors?.length || !rows?.length || rows.length >= 10000)
    throw Error('Incomplete rank90 sales or unexpected shop timezone: ' + JSON.stringify(shopifyqlQuery.parseErrors))
  const units = new Map<string, number>()
  for (const row of rows) {
    if (row.product_id == null) continue
    const n = Number(row.net_items_sold)
    if (!Number.isSafeInteger(n) || row.net_items_sold == null) throw Error('Invalid rank90 sales')
    units.set(String(row.product_id), n)
  }
  if (!units.size) throw Error('Missing rank90 product IDs')
  return units
}

function publicRanks(raw: Rank90): Rank90 {
  const rows = Object.values(raw)
  const max = (i: number) => rows.reduce((m, row) => Math.max(m, Math.abs(row[i])), 0)
  const sales = max(0), stock = max(1)
  const scale = (n: number, peak: number) => peak ? Number(((n / peak) * 1e9).toFixed(4)) : 0
  return Object.fromEntries(Object.entries(raw).map(([id, [n, s, band]]) => [id, [scale(n, sales), scale(s, stock), band]]))
}

async function activeRanks(client: ShopifyClient, products: Product[], sales: Map<string, number>) {
  // Fetch large sets in batches. Never mutate the legacy sample used for product scores.
  const large = products.filter(p => p.variants.pageInfo.hasNextPage).map(p => p.id)
  const expanded = new Map<string, Product['variants']>()
  for (let i = 0; i < large.length; i += 8) {
    const ids = large.slice(i, i + 8)
    const { nodes } = await retryShopify5xx(() => client.graphql<{ nodes: Pick<Product, 'id' | 'variants'>[] }>(
      'query($ids:[ID!]!){nodes(ids:$ids){... on Product{id variants(first:150){pageInfo{hasNextPage endCursor} nodes{inventoryQuantity}}}}}', { ids }))
    for (const node of nodes) expanded.set(node.id, node.variants)
  }
  const raw: Rank90 = {}
  const eligible = new Set<string>()
  for (const p of products) {
    const id = p.id.split('/').pop()!
    if (!/^\d+$/.test(id)) throw Error('Invalid rank90 product ID')
    let variants = expanded.get(p.id) ?? p.variants
    let stock = 0, positive = 0, sizes = 0
    for (;;) {
      for (const v of variants.nodes) {
        sizes++
        if (qty(v) > 0) positive++
        stock += Math.max(0, qty(v))
      }
      if (!variants.pageInfo.hasNextPage) break
      const c = variants.pageInfo.endCursor
      if (!c) throw Error('Missing rank90 variant cursor')
      const { node } = await retryShopify5xx(() => client.graphql<{ node: Pick<Product, 'variants'> }>(
        'query($id:ID!,$c:String!){node(id:$id){... on Product{variants(first:250,after:$c){pageInfo{hasNextPage endCursor} nodes{inventoryQuantity}}}}}', { id: p.id, c }))
      variants = node.variants
    }
    if (positive > sizes * 0.4) eligible.add(id)
    raw[id] = [sales.get(id) ?? 0, stock, sizes && positive === sizes ? 2 : positive * 2 > sizes ? 1 : 0]
  }
  return { raw, eligible }
}

const cmp = (a: (number | string)[], b: (number | string)[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0 }

async function paged<T>(client: ShopifyClient, q: string, path: string[], v: Record<string, unknown> = {}): Promise<T[]> {
  const out: T[] = []
  let c: string | null = null
  for (;;) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let d: any = await retryShopify5xx(() => client.graphql(q, { ...v, c }))
    for (const k of path) d = d?.[k]
    if (!d) {
      if (path[0] === 'products') throw Error('Missing active catalog page')
      return out
    }
    out.push(...d.nodes)
    if (!d.pageInfo.hasNextPage) return out
    c = d.pageInfo.endCursor
  }
}

export async function buildRankCatalog(client: ShopifyClient) {
  const sales = await completeSales(client)
  const active = await paged<Product>(client, `query($c:String){products(first:100,after:$c,query:"status:active"){pageInfo{hasNextPage endCursor} nodes{${PF}}}}`, ['products'])
  if (!active.length) throw Error('Empty rank90 catalog')
  const roundelRanks = await activeRanks(client, active, sales)
  return { active, roundelRanks }
}

export async function buildRecoPlan(client: ShopifyClient) {
  const sold = await salesLast30d(client, 90)      // bare numeric id → units
  const S = (gid: string) => sold.get(gid.split('/').pop() ?? '') ?? 0
  const { active, roundelRanks } = await buildRankCatalog(client)
  const { raw } = roundelRanks
  const rank = (p: Product) => raw[p.id.split('/').pop()!]
  const all = active.filter(p => !bad(p))
  const fams = new Map<string, { g: string; k: string | null; c: string; ps: Product[] }>()
  for (const p of all) {
    const f = `${gender(p)}|${kind(p)}|${code(p.tags)}`
    if (!fams.has(f)) fams.set(f, { g: gender(p), k: kind(p), c: code(p.tags)!, ps: [] })
    fams.get(f)!.ps.push(p)
  }
  const famStats = (ps: Product[]) => {
    const skus = ps.flatMap(p => p.variants.nodes)
    const r = skus.filter(v => qty(v) > 0).length / Math.max(1, skus.length)
    const key: Key = [r >= 0.8 ? 0 : r >= 0.5 ? 1 : 2, -ps.filter(good).length, -ps.reduce((s, p) => s + S(p.id), 0)]
    const sold90 = ps.reduce((sum, p) => sum + rank(p)[0], 0)
    const stock = ps.reduce((sum, p) => sum + rank(p)[1], 0)
    return { key, sold90, stock, rate: Math.round(r * 100) }
  }
  const famKey = new Map<string, Key>()
  for (const f of fams.values()) { const { key } = famStats(f.ps); for (const p of f.ps) famKey.set(p.id, key) }
  const fbtSorted = (ids: string[]) => ids.map((id, i) => ({ id, i })).sort((a, b) => cmp([...(famKey.get(a.id) ?? [3, 0, 0]), a.i], [...(famKey.get(b.id) ?? [3, 0, 0]), b.i])).map(x => x.id)

  const scores = new Map<string, number>()
  for (const p of all) scores.set(p.id, (ratio(p) >= 0.5 ? 1_000_000 : 0) + S(p.id))

  const colls = (await paged<Coll>(client, 'query($c:String){collections(first:250,after:$c){pageInfo{hasNextPage endCursor} nodes{id handle title templateSuffix}}}', ['collections']))
    .filter(c => TEMPLATES.has(c.templateSuffix ?? ''))

  const plan: RecoRow[] = []
  for (const c of colls) {
    const cp = (await paged<Product>(client, `query($c:String,$h:String!){collectionByHandle(handle:$h){products(first:100,after:$c){pageInfo{hasNextPage endCursor} nodes{${PF}}}}}`, ['collectionByHandle', 'products'], { h: c.handle })).filter(p => !bad(p))
    const fb = await retryShopify5xx(() => client.graphql<{ collectionByHandle: { metafield: { value: string } | null } | null }>(
      'query($h:String!){collectionByHandle(handle:$h){metafield(namespace:"custom",key:"fbt_products"){value}}}', { h: c.handle }))
    const fbIds: string[] = fb.collectionByHandle?.metafield?.value ? JSON.parse(fb.collectionByHandle.metafield.value) : []
    const fbt = fbIds.length ? fbtSorted(fbIds) : []
    const own = new Set(cp.map(p => code(p.tags)))
    const row: RecoRow = { id: c.id, handle: c.handle, title: c.title, own: [...own].filter(Boolean).sort().join('/'), products: cp.length,
      fbt, fbtChanged: fbIds.length > 0 && fbt.join() !== fbIds.join() }
    plan.push(row)
    if (!cp.length) { row.skip = 'no active products'; continue }
    const ks = new Set(cp.map(kind)); const gs = new Set(cp.map(gender))
    if (ks.size !== 1 || ks.has(null)) { row.skip = 'mixed kinds ' + [...ks].map(String).sort().join(','); continue }
    let k = [...ks][0]!
    const g = gs.size === 1 ? [...gs][0] : 'All'
    if (k === 'Jackets') k = 'Kurtas'   // owner 27 Nov: jacket pages show More Kurtas, never More Jackets

    const build = (kinds: Set<string>) => {
      const styles = [...fams.values()].filter(f => (g === 'All' || f.g === g) && f.k && kinds.has(f.k) && !own.has(f.c))
        .map(f => ({ f, ...famStats(f.ps) })).sort((a, b) => cmp([-a.sold90, -a.stock, a.f.c], [-b.sold90, -b.stock, b.f.c]))
      const picks: Product[] = []; const stats: Stat[] = []
      for (const s of styles) {
        const best = s.f.ps.filter(p => rank(p)[1] > 0)
          .sort((a, b) => rank(b)[2] - rank(a)[2] || rank(b)[0] - rank(a)[0] || rank(b)[1] - rank(a)[1] || a.id.localeCompare(b.id))[0]
        if (!best) continue
        picks.push(best)
        stats.push({ code: s.f.c, type: s.f.ps[0].productType ?? '', card: best.title, instock: s.rate, good: -s.key[1], colours: s.f.ps.length, sold90: s.sold90 })
      }
      return { picks, stats }
    }
    const [oppKinds, oppLabel]: [Set<string>, string] = k === 'Bottoms' ? [TOPS, 'Tops'] : (TOPS.has(k) || k === 'Winter') ? [new Set(['Bottoms']), 'Bottoms'] : [new Set(), '']
    const more = build(new Set([k]))
    const pair = oppKinds.size ? build(oppKinds) : { picks: [], stats: [] }
    Object.assign(row, { kind: k, gender: g, more: more.picks.map(p => p.id), stats: more.stats,
      pair: pair.picks.map(p => p.id), pairLabel: oppLabel ? 'More ' + oppLabel : '', pairStats: pair.stats })
  }
  const codeOf = new Map<string, string>(all.map(p => [p.id, code(p.tags) ?? p.handle]))
  return { plan, scores, codeOf, roundelRanks, rank90: publicRanks(raw) }
}

/** Writes only values that changed (reads the current metafields first), so an hourly run is cheap. */
export type RecoChange = { title: string; handle: string; block: string; summary: string }

/** "SDCP 3 → 1 · SDPL out · SDLP in" — what moved between two ordered lists of style codes. */
export function diffCodes(before: string[], after: string[]): string {
  const out: string[] = []
  after.forEach((c, i) => { const j = before.indexOf(c); if (j === -1) out.push(`${c} in (#${i + 1})`); else if (j !== i) out.push(`${c} ${j + 1} → ${i + 1}`) })
  before.forEach(c => { if (!after.includes(c)) out.push(`${c} out`) })
  return out.length > 10 ? out.slice(0, 10).join(' · ') + ` · +${out.length - 10} more` : out.join(' · ')
}

export async function writeRecoPlan(client: ShopifyClient, plan: RecoRow[], scores: Map<string, number>, codeOf: Map<string, string>, rank90: Rank90) {
  type Cur = { id: string; more: { value: string } | null; pair: { value: string } | null }
  const cur = new Map<string, Cur>()
  const ids = plan.map(r => r.id)
  for (let i = 0; i < ids.length; i += 100) {
    const d = await retryShopify5xx(() => client.graphql<{ nodes: (Cur | null)[] }>(
      'query($ids:[ID!]!){nodes(ids:$ids){... on Collection{id more:metafield(namespace:"custom",key:"more_products"){value} pair:metafield(namespace:"custom",key:"pair_products"){value}}}}', { ids: ids.slice(i, i + 100) }))
    for (const n of d.nodes) if (n) cur.set(n.id, n)
  }
  const curScore = new Map<string, string>()
  const pids = [...scores.keys()]
  for (let i = 0; i < pids.length; i += 250) {
    const d = await retryShopify5xx(() => client.graphql<{ nodes: ({ id: string; m: { value: string } | null } | null)[] }>(
      'query($ids:[ID!]!){nodes(ids:$ids){... on Product{id m:metafield(namespace:"custom",key:"reco_score"){value}}}}', { ids: pids.slice(i, i + 250) }))
    for (const n of d.nodes) if (n?.m) curScore.set(n.id, n.m.value)
  }
  const same = (a: string | undefined, b: string[]) => { try { return JSON.stringify(JSON.parse(a ?? 'null')) === JSON.stringify(b) } catch { return false } }
  const mf: { ownerId: string; namespace: string; key: string; type: string; value: string }[] = []
  const L = 'list.product_reference'
  const changes: RecoChange[] = []
  const codes = (v: string | undefined) => { try { return (JSON.parse(v ?? '[]') as string[]).map(id => codeOf.get(id) ?? '?') } catch { return [] } }
  for (const r of plan) {
    const label = 'More ' + (r.kind === 'Winter' ? 'Winter Wears' : r.kind)
    if (r.more?.length && !same(cur.get(r.id)?.more?.value, r.more)) {
      mf.push({ ownerId: r.id, namespace: 'custom', key: 'more_products', type: L, value: JSON.stringify(r.more) })
      changes.push({ title: r.title, handle: r.handle, block: label, summary: diffCodes(codes(cur.get(r.id)?.more?.value), r.more.map(id => codeOf.get(id) ?? '?')) || 'same styles, new colour cards' })
    }
    if (r.pair?.length && !same(cur.get(r.id)?.pair?.value, r.pair)) {
      mf.push({ ownerId: r.id, namespace: 'custom', key: 'pair_products', type: L, value: JSON.stringify(r.pair) })
      changes.push({ title: r.title, handle: r.handle, block: 'Pair It With · ' + r.pairLabel, summary: diffCodes(codes(cur.get(r.id)?.pair?.value), r.pair.map(id => codeOf.get(id) ?? '?')) || 'same styles, new colour cards' })
    }
    if (r.fbtChanged) {
      mf.push({ ownerId: r.id, namespace: 'custom', key: 'fbt_products', type: L, value: JSON.stringify(r.fbt) })
      changes.push({ title: r.title, handle: r.handle, block: 'Bought Together (order)', summary: 'reordered by legacy stock and sales' })
    }
  }
  for (const [pid, v] of scores) if (curScore.get(pid) !== String(v)) mf.push({ ownerId: pid, namespace: 'custom', key: 'reco_score', type: 'number_integer', value: String(v) })
  const errors: string[] = []
  let rank90Written = false
  try {
    const { shop } = await retryShopify5xx(() => client.graphql<{ shop: { id: string; metafield: { value: string } | null } }>(
      'query{shop{id metafield(namespace:"custom",key:"rank90"){value}}}'))
    const value = JSON.stringify(rank90)
    const current = JSON.parse(shop.metafield?.value ?? 'null')
    if (!current || Object.keys(current).length !== Object.keys(rank90).length ||
        Object.entries(rank90).some(([id, row]) => JSON.stringify(current[id]) !== JSON.stringify(row))) {
      const m = [{ ownerId: shop.id, namespace: 'custom', key: 'rank90', type: 'json', value }]
      const { metafieldsSet } = await retryShopify5xx(() => client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
        'mutation($m:[MetafieldsSetInput!]!){metafieldsSet(metafields:$m){userErrors{message}}}', { m }))
      errors.push(...metafieldsSet.userErrors.map(e => 'rank90: ' + e.message))
      rank90Written = !metafieldsSet.userErrors.length
    }
  } catch (e) {
    errors.push('rank90: ' + String(e))
  }
  for (let i = 0; i < mf.length; i += 25) {
    const o = await retryShopify5xx(() => client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
      'mutation($m:[MetafieldsSetInput!]!){metafieldsSet(metafields:$m){userErrors{message}}}', { m: mf.slice(i, i + 25) }))
    errors.push(...o.metafieldsSet.userErrors.map(e => e.message))
  }
  const by = (k: string) => mf.filter(m => m.key === k).length
  return { written: mf.length + Number(rank90Written), rank90Written, rank90Products: Object.keys(rank90).length, more: by('more_products'), pair: by('pair_products'), fbt: by('fbt_products'), scores: by('reco_score'), errors: errors.slice(0, 5), changes }
}

/** Rewrites the "Collection Sorting (hourly)" tab with every collection's lists. */
export type RecoRunInfo = { trigger: string; more: number; pair: number; fbt: number; scores: number; errors: string[]; changes: RecoChange[] }

/** Rewrites the "Collection Sorting (hourly)" tab (last-run line on top) and appends this run to the run-log tab. */
export async function writeRecoSheet(plan: RecoRow[], run?: RecoRunInfo): Promise<number> {
  const creds = await loadCredentials()
  if (!creds) throw new Error('Google service account not configured')
  const { google } = await import('googleapis')
  const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
  const sheets = google.sheets({ version: 'v4', auth })
  const meta = await sheets.spreadsheets.get({ spreadsheetId: SORT_SHEET_ID, fields: 'sheets.properties' })
  if (!(meta.data.sheets ?? []).some(s => s.properties?.title === SORT_TAB))
    await sheets.spreadsheets.batchUpdate({ spreadsheetId: SORT_SHEET_ID, requestBody: { requests: [{ addSheet: { properties: { title: SORT_TAB, gridProperties: { frozenRowCount: 2 } } } }] } })
  const hasLog = (meta.data.sheets ?? []).some(s => s.properties?.title === LOG_TAB)
  if (!hasLog) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId: SORT_SHEET_ID, requestBody: { requests: [{ addSheet: { properties: { title: LOG_TAB, gridProperties: { frozenRowCount: 1 } } } }] } })
    await sheets.spreadsheets.values.update({ spreadsheetId: SORT_SHEET_ID, range: `'${LOG_TAB}'!A1`, valueInputOption: 'RAW', requestBody: { values: [['Run time (IST)', 'Trigger', 'Collection', 'Block', 'What changed', 'More lists', 'Pair lists', 'Bought Together', 'Product scores', 'Errors']] } })
  }
  const now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  const rows: (string | number)[][] = [
    [run
      ? `Last run ${now} IST (${run.trigger}) · ${run.changes.length ? run.changes.length + ' list changes (' + new Set(run.changes.map(c => c.handle)).size + ' collections)' : 'no list changes'} · ${run.scores} product scores updated · errors: ${run.errors.length ? run.errors.join('; ') : 'none'} · timeline: tab "${LOG_TAB}"`
      : `Updated ${now} IST (Product Lister, hourly)`],
    ['Collection name', 'Collection product code', 'Collection URL', 'Block title', 'Rank', 'Style code', 'Style', 'Card (colour shown)', 'In-stock rate %', 'Good-stock colours', 'Sold 90 days'],
  ]
  for (const r of plan) {
    const url = 'https://saadaa.in/collections/' + r.handle
    const head = [r.title, r.own, `=HYPERLINK("${url}","${url}")`]
    if (r.skip) { rows.push([...head, `(no list: ${r.skip})`]); continue }
    const label = 'More ' + (r.kind === 'Winter' ? 'Winter Wears' : r.kind)
    if (!r.stats?.length) { rows.push([...head, label + ' (no other styles)']); continue }
    r.stats.forEach((s, i) => rows.push([...head, label, i + 1, s.code, s.type, s.card, s.instock, `${s.good}/${s.colours}`, s.sold90]))
    ;(r.pairStats ?? []).forEach((s, i) => rows.push([...head, 'Pair It With · ' + r.pairLabel, i + 1, s.code, s.type, s.card, s.instock, `${s.good}/${s.colours}`, s.sold90]))
  }
  await sheets.spreadsheets.values.clear({ spreadsheetId: SORT_SHEET_ID, range: `'${SORT_TAB}'!A1:Z` })
  await sheets.spreadsheets.values.update({ spreadsheetId: SORT_SHEET_ID, range: `'${SORT_TAB}'!A1`, valueInputOption: 'USER_ENTERED', requestBody: { values: [...rows, [''], ...RULE.map(x => [x])] } })
  if (run) {
    const t = now + ' IST'
    const log: (string | number)[][] = [[t, run.trigger, run.changes.length ? `${new Set(run.changes.map(c => c.handle)).size} collections changed` : 'no list changes', '', '', run.more, run.pair, run.fbt, run.scores, run.errors.length ? run.errors.join('; ') : 'none']]
    for (const c of run.changes) log.push([t, '', `=HYPERLINK("https://saadaa.in/collections/${c.handle}","${c.title.replace(/"/g, "'")}")`, c.block, c.summary])
    // Keep only the latest run: the previous run's rows are replaced, not appended (owner, 30 Nov 2026).
    await sheets.spreadsheets.values.clear({ spreadsheetId: SORT_SHEET_ID, range: `'${LOG_TAB}'!A2:J` })
    await sheets.spreadsheets.values.update({ spreadsheetId: SORT_SHEET_ID, range: `'${LOG_TAB}'!A2`, valueInputOption: 'USER_ENTERED', requestBody: { values: log } })
  }
  return rows.length - 2
}
