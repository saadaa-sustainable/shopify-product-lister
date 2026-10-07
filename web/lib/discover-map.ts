import type { ShopifyClient } from '@/lib/shopify-client'
import { isAbHidden } from '@/lib/ab-copy'

/** Builds assets/discover-map.json for the lean collection template's Discover panel: one card per
 *  product type, grouped into tabs, each card fronted by a representative product chosen for stock
 *  depth, best-seller rank and a colour not already used by an earlier card. The old collection
 *  page ran exactly this in the browser against the Storefront API on every visit; here it runs
 *  nightly and ships as ~17 KB of JSON. Mirror of scripts/discover_map.py in the theme repo. */

export const DISCOVER_FILE = 'assets/discover-map.json'
const CATALOGS = { women: 'women-shop-all', men: 'men' } as const

interface Prod { handle: string; ptype: string; rank: number; inv: number; skuCount: number; skuGt0: number; image: string | null; colour: string }
export interface DiscoverCard { label: string; type: string; handle: string; image: string }
export interface DiscoverGroup { group: string; cards: DiscoverCard[] }
export type DiscoverMap = { generatedAt: string } & Record<keyof typeof CATALOGS, DiscoverGroup[]>

async function catalogue(client: ShopifyClient, handle: string): Promise<Prod[]> {
  const out: Prod[] = []
  let cursor: string | null = null
  for (;;) {
    const d: { collectionByHandle: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: {
      handle: string; productType: string; status: string; tags: string[]; totalInventory: number | null; featuredImage: { url: string } | null
      colour: { value: string } | null; variants: { nodes: { inventoryQuantity: number | null }[] } }[] } } | null } =
      await client.graphql(
        `query($h: String!, $a: String) { collectionByHandle(handle: $h) { products(first: 250, after: $a, sortKey: BEST_SELLING) {
           pageInfo { hasNextPage endCursor }
           nodes { handle productType status tags totalInventory featuredImage { url }
                   colour: metafield(namespace: "custom", key: "product_variant_name") { value }
                   variants(first: 30) { nodes { inventoryQuantity } } } } } }`, { h: handle, a: cursor })
    const page = d.collectionByHandle?.products
    if (!page) break
    for (const p of page.nodes) {
      if (p.status !== 'ACTIVE' || !p.productType || isAbHidden(p.tags)) continue
      const qs = p.variants.nodes.map(v => v.inventoryQuantity ?? 0)
      out.push({ handle: p.handle, ptype: p.productType, rank: out.length, inv: p.totalInventory ?? 0,
        skuCount: qs.length, skuGt0: qs.filter(q => q > 0).length, image: p.featuredImage?.url ?? null, colour: p.colour?.value ?? '' })
    }
    if (!page.pageInfo.hasNextPage) break
    cursor = page.pageInfo.endCursor
  }
  return out
}

/** Tab heuristic — order matters: T-Shirts before Shirts, Shirts before Pants ("Short Sleeve Shirt"). */
export function groupOf(label: string): string {
  const l = label.toLowerCase()
  if (/t-?shirt|polo/.test(l)) return 'T-Shirts'
  if (/kurta/.test(l)) return 'Kurtas'
  if (/shirt/.test(l)) return 'Shirts'
  if (/pant|palazzo|trouser|pyjama|jogger|short(s\b|\s)|jeans|chino/.test(l)) return 'Pants'
  if (/top\b|blouse|waist ?coat|vest|camisole|tunic/.test(l)) return 'Tops'
  if (/dress/.test(l)) return 'Dresses'
  if (/co-?ord|\bset\b/.test(l)) return 'Sets'
  return 'More'
}
const colourKey = (c: string) => c.toLowerCase().replace(/\b(jet|deep|dark|light|pale|bright|neon|classic|solid)\b/g, ' ').replace(/\s+/g, ' ').trim()

export function buildGroups(products: Prod[]): DiscoverGroup[] {
  type G = { label: string; type: string; products: Prod[]; inv: number; cands: Prod[]; bestRank: number; rep?: Prod }
  const groups = new Map<string, G>()
  for (const p of products) {
    const g = groups.get(p.ptype) ?? { label: p.ptype.replace(/^(Women|Men)\s+/i, ''), type: p.ptype, products: [], inv: 0, cands: [], bestRank: Infinity }
    g.products.push(p); g.inv += p.inv; groups.set(p.ptype, g)
  }
  for (const g of groups.values()) {
    let cand = g.products.filter(p => p.skuCount && p.skuGt0 / p.skuCount > 0.4 && p.image)
    if (!cand.length) cand = g.products.filter(p => p.image && p.inv > 0)
    const full = (p: Prod) => (p.skuCount && p.skuGt0 === p.skuCount ? 0 : 1)
    const ratio = (p: Prod) => (p.skuCount ? p.skuGt0 / p.skuCount : 0)
    cand.sort((a, b) => full(a) - full(b) || a.rank - b.rank || b.inv - a.inv || ratio(b) - ratio(a))
    g.cands = cand; g.bestRank = cand[0]?.rank ?? Infinity
  }
  const secs = new Map<string, G[]>()
  for (const g of groups.values()) {
    if (!g.inv || !g.cands.length) continue
    const grp = groupOf(g.label)
    secs.set(grp, [...(secs.get(grp) ?? []), g])
  }
  for (const list of secs.values()) list.sort((a, b) => a.bestRank - b.bestRank || b.inv - a.inv)
  const used = new Map<string, number>()
  for (const list of secs.values()) for (const g of list) {
    let pick: Prod | null = null, pickKey = '', best = Infinity
    for (const c of g.cands) {
      const k = colourKey(c.colour), n = k ? (used.get(k) ?? 0) : 0
      if (n === 0) { pick = c; pickKey = k; break }
      if (n < best) { best = n; pick = c; pickKey = k }
    }
    g.rep = pick ?? g.cands[0]
    if (pickKey) used.set(pickKey, (used.get(pickKey) ?? 0) + 1)
  }
  const order = [...secs.keys()].filter(k => k !== 'More').concat(secs.has('More') ? ['More'] : [])
  return order.map(grp => ({ group: grp, cards: secs.get(grp)!.map(g => ({
    label: g.label, type: g.type, handle: g.rep!.handle, image: `${g.rep!.image!.split('?')[0]}?width=520` })) }))
}

export async function buildDiscoverMap(client: ShopifyClient): Promise<{ map: DiscoverMap; body: string }> {
  const map = { generatedAt: new Date().toISOString() } as DiscoverMap
  for (const [gender, handle] of Object.entries(CATALOGS) as [keyof typeof CATALOGS, string][]) {
    map[gender] = buildGroups(await catalogue(client, handle))
  }
  return { map, body: JSON.stringify(map) }
}
