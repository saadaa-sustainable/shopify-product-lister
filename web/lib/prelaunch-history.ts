import type { ShopifyClient } from '@/lib/shopify-client'

/**
 * Apply/restore audit for pre-launch display pricing.
 *
 * Lives in a shop-level json metafield so every tool that touches the pre-launch metafields
 * writes to the same log — the pricing tool applies by tag, the checklist restores by product,
 * and both have to agree on which tags are still running.
 */
const NAMESPACE = 'custom'
const HISTORY_KEY = 'prelaunch_history' // newest first, capped
const CAP = 100

export interface HistoryEntry {
  ts: string
  user: string
  action: 'apply' | 'clear'
  tag: string
  price?: string
  compareAt?: string
  count: number
}

export async function readHistory(client: ShopifyClient): Promise<{ shopId: string; history: HistoryEntry[] }> {
  const d = await client.graphql<{ shop: { id: string; mf: { value: string } | null } }>(
    `{ shop { id mf: metafield(namespace: "${NAMESPACE}", key: "${HISTORY_KEY}") { value } } }`)
  let history: HistoryEntry[] = []
  try { history = d.shop.mf ? JSON.parse(d.shop.mf.value) : [] } catch { history = [] }
  return { shopId: d.shop.id, history }
}

/** Appends one or more entries (newest first). Returns the trimmed log. */
export async function appendHistory(client: ShopifyClient, entries: HistoryEntry | HistoryEntry[]): Promise<HistoryEntry[]> {
  const list = Array.isArray(entries) ? entries : [entries]
  if (!list.length) return (await readHistory(client)).history
  const { shopId, history } = await readHistory(client)
  const next = [...list, ...history].slice(0, CAP)
  await client.graphql(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: shopId, namespace: NAMESPACE, key: HISTORY_KEY, type: 'json', value: JSON.stringify(next) }] })
  return next
}

/** Tags whose most recent action was an apply — i.e. still showing a pre-launch price. */
export function activeTags(history: HistoryEntry[]): HistoryEntry[] {
  const seen = new Set<string>()
  const out: HistoryEntry[] = []
  for (const h of history) {
    if (seen.has(h.tag)) continue
    seen.add(h.tag)
    if (h.action === 'apply') out.push(h)
  }
  return out
}
