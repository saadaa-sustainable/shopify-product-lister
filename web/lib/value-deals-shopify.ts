import 'server-only'

import { genderOf, isSingle, kindOf, type VdProduct } from './value-deals'
import { clientFromEnv } from './shopify-client'
import { STOREFRONT_TOKEN } from './subpage-snapshots'

const TTL = 10 * 60 * 1000
const FIELDS = `id handle title productType tags totalInventory featuredImage { url(transform: { maxWidth: 360 }) }
  priceRange { minVariantPrice { amount } } compareAtPriceRange { maxVariantPrice { amount } }
  fam: metafield(namespace: "custom", key: "product_variants") { value } col: metafield(namespace: "custom", key: "product_variant_name") { value }
  pair: metafield(namespace: "custom", key: "pair_it_with") { value }
  variants(first: 15) { nodes { quantityAvailable selectedOptions { name value } } }`

interface Node {
  id: string; handle: string; title: string; productType: string; tags: string[]; totalInventory: number | null
  featuredImage: { url: string } | null
  priceRange: { minVariantPrice: { amount: string } }; compareAtPriceRange: { maxVariantPrice: { amount: string } }
  fam: { value: string } | null; col: { value: string } | null; pair: { value: string } | null
  variants: { nodes: { quantityAvailable: number | null; selectedOptions: { name: string; value: string }[] }[] }
}
interface Page<T> { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: T[] }

/** Storefront API with the cart's own key, so the team sees the stock and prices a shopper sees. */
async function ask<T>(query: string, variables: object): Promise<T> {
  const res = await fetch('https://saadaa-design.myshopify.com/api/2025-10/graphql.json', {
    method: 'POST', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': STOREFRONT_TOKEN },
    body: JSON.stringify({ query, variables }),
  })
  const json = await res.json().catch(() => null) as { data?: T; errors?: { message: string }[] } | null
  if (!res.ok || !json?.data || json.errors?.length) throw new Error(`Storefront API: ${json?.errors?.[0]?.message ?? res.status}`)
  return json.data
}

async function every<T>(read: (after: string | null) => Promise<Page<T>>): Promise<T[]> {
  const out: T[] = []
  for (let after: string | null = null; ;) {
    const page: Page<T> = await read(after)
    out.push(...page.nodes)
    if (!page.pageInfo.hasNextPage) return out
    after = page.pageInfo.endCursor
  }
}

const goodbye = (handle: string) => every<{ id: string }>(async a =>
  (await ask<{ collection: { products: Page<{ id: string }> } | null }>('query($h: String!, $a: String) { collection(handle: $h) { products(first: 250, after: $a) { pageInfo { hasNextPage endCursor } nodes { id } } } }', { h: handle, a })).collection?.products
    ?? { pageInfo: { hasNextPage: false, endCursor: '' }, nodes: [] })

function ids(value: string | undefined): string[] {
  try { const v: unknown = JSON.parse(value ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [] } catch { return [] }
}

let memo: { at: number; data: Promise<VdProduct[]> } | null = null

/** Every single product on the site in best-selling order. Kept for 10 minutes per server; `fresh` reads again. */
export function loadProducts(fresh = false): Promise<VdProduct[]> {
  if (memo && !fresh && Date.now() - memo.at < TTL) return memo.data
  const data = (async () => {
    const [nodes, women, men] = await Promise.all([
      every<Node>(async a => (await ask<{ products: Page<Node> }>(`query($a: String) { products(first: 250, after: $a, sortKey: BEST_SELLING) { pageInfo { hasNextPage endCursor } nodes { ${FIELDS} } } }`, { a })).products),
      goodbye('women-goodbye-edition'), goodbye('men-goodbye-edition'),
    ])
    const bye = new Set([...women, ...men].map(p => p.id))
    // The colour list is long and the same on every colour of a style; the page only needs to know which ones match.
    const groups = new Map<string, string>()
    const family = (value: string | undefined, handle: string) => {
      const list = ids(value).sort().join()
      if (!list) return handle
      if (!groups.has(list)) groups.set(list, `g${groups.size}`)
      return groups.get(list)!
    }
    return nodes.flatMap((n): VdProduct[] => {
      const gender = genderOf(n.productType, n.title)
      if (!gender || !isSingle(n.productType, n.title, n.tags)) return []
      const sizes: Record<string, number> = {}
      for (const v of n.variants.nodes) for (const o of v.selectedOptions) if (/size/i.test(o.name)) sizes[o.value] = Math.max(0, v.quantityAvailable ?? 0)
      return [{
        id: n.id, handle: n.handle, title: n.title, type: n.productType, gender, kind: kindOf(`${n.title} ${n.productType}`), family: family(n.fam?.value, n.handle), colour: n.col?.value ?? '',
        image: n.featuredImage?.url ?? null, price: Number(n.priceRange.minVariantPrice.amount), mrp: Number(n.compareAtPriceRange.maxVariantPrice.amount), stock: Math.max(0, n.totalInventory ?? 0), sizes, goodbye: bye.has(n.id), pairs: ids(n.pair?.value),
      }]
    })
  })()
  memo = { at: Date.now(), data }
  data.catch(() => { memo = null })
  return data
}

/** Writes custom.pair_it_with on one product (removes it when the list is empty). */
export async function savePairs(id: string, pairs: readonly string[]): Promise<void> {
  const client = clientFromEnv(), key = { ownerId: id, namespace: 'custom', key: 'pair_it_with' }
  const r = pairs.length
    ? (await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>('mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }', { m: [{ ...key, type: 'list.product_reference', value: JSON.stringify(pairs) }] })).metafieldsSet
    : (await client.graphql<{ metafieldsDelete: { userErrors: { message: string }[] } }>('mutation($m: [MetafieldIdentifierInput!]!) { metafieldsDelete(metafields: $m) { userErrors { message } } }', { m: [key] })).metafieldsDelete
  if (r.userErrors.length) throw new Error(r.userErrors.map(e => e.message).join(' '))
  const p = memo && (await memo.data).find(x => x.id === id)
  if (p) p.pairs = [...pairs]
}
