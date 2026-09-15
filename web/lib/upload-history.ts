import type { ShopifyClient } from '@/lib/shopify-client'

/**
 * Run log for the spreadsheet upload — one entry per batch, newest first, in a shop-level
 * json metafield (same pattern as prelaunch_history and color_launch_history). Answers
 * "what did that upload create, what went wrong on which row, and which colour families
 * were rewritten afterwards".
 */
const NAMESPACE = 'custom'
const KEY = 'upload_history'
const CAP = 60

export interface UploadRunProduct {
  id: string
  title: string
  handle: string
  /** Sheet row number, so a failure can be found in the spreadsheet. */
  row: number
  status: 'success' | 'partial' | 'error' | 'skipped'
  /** Colour family (style-code tag) this product belongs to. */
  family?: string
  metafieldsOk?: number
  metafieldsTotal?: number
  channels?: number
  category?: string
  /** Why the row failed or came out partial. */
  issues?: string[]
}

export interface UploadRun {
  id: string
  ts: string
  user: string
  filename: string | null
  templateSuffix?: string
  rows: number
  created: number
  partial: number
  failed: number
  products: UploadRunProduct[]
  families: { code: string; members: number; updated: number; error?: string }[]
  sheetLog?: string
  undoneAt?: string
  undoneBy?: string
  activatedAt?: string
  activatedBy?: string
}

export async function readUploadHistory(client: ShopifyClient): Promise<{ shopId: string; history: UploadRun[] }> {
  const d = await client.graphql<{ shop: { id: string; mf: { value: string } | null } }>(
    `{ shop { id mf: metafield(namespace: "${NAMESPACE}", key: "${KEY}") { value } } }`)
  let history: UploadRun[] = []
  try { history = d.shop.mf ? JSON.parse(d.shop.mf.value) : [] } catch { history = [] }
  return { shopId: d.shop.id, history }
}

async function write(client: ShopifyClient, shopId: string, runs: UploadRun[]): Promise<void> {
  await client.graphql(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: shopId, namespace: NAMESPACE, key: KEY, type: 'json', value: JSON.stringify(runs) }] })
}

/** Adds a run, or replaces one already stored under the same id (the family step lands later). */
export async function saveUploadRun(client: ShopifyClient, run: UploadRun): Promise<void> {
  const { shopId, history } = await readUploadHistory(client)
  const rest = history.filter(r => r.id !== run.id)
  await write(client, shopId, [run, ...rest].slice(0, CAP))
}

export async function updateUploadRun(client: ShopifyClient, id: string, patch: Partial<UploadRun>): Promise<UploadRun | null> {
  const { shopId, history } = await readUploadHistory(client)
  const i = history.findIndex(r => r.id === id)
  if (i < 0) return null
  const next = [...history]
  next[i] = { ...next[i], ...patch }
  await write(client, shopId, next)
  return next[i]
}
