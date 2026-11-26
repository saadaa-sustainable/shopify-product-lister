import type { ShopifyClient } from '@/lib/shopify-client'

/** Units sold per product over the last 30 days, keyed by the bare numeric product id.
 *  ShopifyQL is the only Admin surface that has it. Shared by most-loved-tabs and nav-rank. */
export async function salesLast30d(client: ShopifyClient, days = 30): Promise<Map<string, number>> {
  const q = `FROM sales SHOW net_items_sold GROUP BY product_id SINCE -${days}d UNTIL today LIMIT 2000`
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
