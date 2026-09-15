import type { ShopifyClient } from '@/lib/shopify-client'

/**
 * Run log for the New Color Launch tool — one entry per launch, newest first, in a shop-level
 * json metafield (same pattern as prelaunch_history). Answers "what did that run create, which
 * existing products got the family metafield rewritten, and what went wrong".
 */
const NAMESPACE = 'custom'
const KEY = 'color_launch_history'
const CAP = 100

export interface LaunchRun {
  id: string
  ts: string
  user: string
  /** Family code guessed from the source's SKU-style tag (e.g. SDVPK), if any. */
  family: string | null
  colors: { name: string; value: string; group: string | null; skus: number }[]
  sources: { id: string; title: string; handle: string }[]
  skippedSameFamily: number
  created: { id: string; title: string; handle: string; color: string; sourceId: string }[]
  /** Every product whose custom.product_variants was rewritten (existing + new). */
  familyUpdated: { id: string; title: string }[]
  success: number
  failed: number
  errors: string[]
}

export async function readLaunchHistory(client: ShopifyClient): Promise<{ shopId: string; history: LaunchRun[] }> {
  const d = await client.graphql<{ shop: { id: string; mf: { value: string } | null } }>(
    `{ shop { id mf: metafield(namespace: "${NAMESPACE}", key: "${KEY}") { value } } }`)
  let history: LaunchRun[] = []
  try { history = d.shop.mf ? JSON.parse(d.shop.mf.value) : [] } catch { history = [] }
  return { shopId: d.shop.id, history }
}

export async function appendLaunchRun(client: ShopifyClient, run: LaunchRun): Promise<void> {
  const { shopId, history } = await readLaunchHistory(client)
  const next = [run, ...history].slice(0, CAP)
  await client.graphql(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: shopId, namespace: NAMESPACE, key: KEY, type: 'json', value: JSON.stringify(next) }] })
}

export function adminProductBase(): string {
  const store = (process.env.SHOPIFY_STORE ?? '').replace(/^https?:\/\//, '').replace(/\.myshopify\.com.*$/, '')
  return store ? `https://admin.shopify.com/store/${store}/products/` : ''
}
