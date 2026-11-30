import type { ShopifyClient } from '@/lib/shopify-client'
import { retryShopify5xx } from '@/lib/shopify-client'

/** Orders containing each product in the last 7 days (bare numeric product id → orders).
 *  Feeds product metafield custom.sold_7d, shown on the product page info strip ("N people bought this in last 7 days", only when 10+). */
export async function ordersLast7d(client: ShopifyClient): Promise<Map<string, number>> {
  const q = 'FROM sales SHOW orders GROUP BY product_id SINCE -7d UNTIL today LIMIT 2000'
  const d = await client.graphql<{
    shopifyqlQuery: { parseErrors: unknown[] | null; tableData: { rows: Record<string, string>[] } | null }
  }>('query($q: String!) { shopifyqlQuery(query: $q) { parseErrors tableData { rows } } }', { q })
  const errs = d.shopifyqlQuery?.parseErrors
  if (errs && errs.length) throw new Error(`ShopifyQL rejected the 7-day orders query: ${JSON.stringify(errs)}`)
  const out = new Map<string, number>()
  for (const row of d.shopifyqlQuery?.tableData?.rows ?? []) out.set(String(row.product_id), Math.round(Number(row.orders)) || 0)
  if (!out.size) throw new Error('ShopifyQL returned no 7-day order rows, refusing to zero every product')
  return out
}

/** Writes custom.sold_7d for every product whose value changed; products with no sales and no stored value are skipped.
 *  limit = test mode: only the first N changed products are written. dry = compute only. */
export async function syncSold7d(client: ShopifyClient, productGids: string[], opts: { limit?: number; dry?: boolean } = {}) {
  const sold = await ordersLast7d(client)
  const gids = new Set(productGids)
  for (const id of sold.keys()) gids.add(`gid://shopify/Product/${id}`)
  const ids = [...gids]
  const cur = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 250) {
    const d = await retryShopify5xx(() => client.graphql<{ nodes: ({ id: string; m: { value: string } | null } | null)[] }>(
      'query($ids:[ID!]!){nodes(ids:$ids){... on Product{id m:metafield(namespace:"custom",key:"sold_7d"){value}}}}', { ids: ids.slice(i, i + 250) }))
    for (const n of d.nodes) if (n?.m) cur.set(n.id, n.m.value)
  }
  let mf = ids.flatMap(gid => {
    const v = sold.get(gid.split('/').pop() ?? '') ?? 0
    const old = cur.get(gid)
    if (old === undefined ? v === 0 : old === String(v)) return []
    return [{ ownerId: gid, namespace: 'custom', key: 'sold_7d', type: 'number_integer', value: String(v) }]
  })
  const changed = mf.length
  if (opts.limit) mf = mf.slice(0, opts.limit)
  const errors: string[] = []
  if (!opts.dry) {
    for (let i = 0; i < mf.length; i += 25) {
      const o = await retryShopify5xx(() => client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
        'mutation($m:[MetafieldsSetInput!]!){metafieldsSet(metafields:$m){userErrors{message}}}', { m: mf.slice(i, i + 25) }))
      errors.push(...o.metafieldsSet.userErrors.map(e => e.message))
    }
  }
  return { considered: ids.length, withSales: sold.size, changed, written: opts.dry ? 0 : mf.length, errors: errors.slice(0, 5), sample: mf.slice(0, 10).map(m => ({ id: m.ownerId.split('/').pop(), value: m.value })) }
}
