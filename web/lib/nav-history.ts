import type { ShopifyClient } from '@/lib/shopify-client'

/**
 * Push log for the drawer menu — one entry per Push, newest first, in a shop metafield.
 * A drawer change used to leave nothing behind but a change-log line, so "who moved that"
 * had no answer.
 */
const NAMESPACE = 'custom'
const KEY = 'nav_history'
const CAP = 40

export interface NavPush {
  id: string
  ts: string
  user: string
  theme: string
  /** One readable line per change applied. */
  changes: string[]
  edited: number
  added: number
  removed: number
  reordered: boolean
}

export async function readNavHistory(client: ShopifyClient): Promise<{ shopId: string; history: NavPush[] }> {
  const d = await client.graphql<{ shop: { id: string; mf: { value: string } | null } }>(
    `{ shop { id mf: metafield(namespace: "${NAMESPACE}", key: "${KEY}") { value } } }`)
  let history: NavPush[] = []
  try { history = d.shop.mf ? JSON.parse(d.shop.mf.value) : [] } catch { history = [] }
  return { shopId: d.shop.id, history }
}

export async function appendNavPush(client: ShopifyClient, push: NavPush): Promise<void> {
  const { shopId, history } = await readNavHistory(client)
  await client.graphql(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: shopId, namespace: NAMESPACE, key: KEY, type: 'json', value: JSON.stringify([push, ...history].slice(0, CAP)) }] })
}
