import type { ShopifyClient } from '@/lib/shopify-client'
import { runStatus, upsertRun, upsertUploadRows } from '@/lib/lister-db'

/**
 * Run log for the spreadsheet upload — one entry per batch, newest first, in a shop-level
 * json metafield (same pattern as prelaunch_history and color_launch_history). Answers
 * "what did that upload create, what went wrong on which row, and which colour families
 * were rewritten afterwards".
 */
const NAMESPACE = 'custom'
const KEY = 'upload_history'
const CAP = 60
/** Raw sheet rows kept per run so a failed row can be re-run later, without letting one
 *  enormous batch fill the metafield. */
const ROWS_CAP = 40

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
  /** Raw sheet rows for the entries that failed or came out partial, keyed by sheet row
   *  number, so "re-run failed rows" works in a later session. */
  failedRows?: { row: number; data: Record<string, string> }[]
  failedRowsTruncated?: boolean
  /** Pinned runs are kept past the cap and sort first. */
  pinned?: boolean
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

/** Drops the oldest unpinned runs once the log is over the cap. A pinned run never ages out. */
export function trim(runs: UploadRun[]): UploadRun[] {
  if (runs.length <= CAP) return runs
  const pinned = runs.filter(r => r.pinned)
  const rest = runs.filter(r => !r.pinned).slice(0, Math.max(0, CAP - pinned.length))
  const keep = new Set([...pinned, ...rest].map(r => r.id))
  return runs.filter(r => keep.has(r.id))
}

/** Adds a run, or replaces one already stored under the same id (the family step lands later). */
export async function saveUploadRun(client: ShopifyClient, run: UploadRun): Promise<void> {
  const { shopId, history } = await readUploadHistory(client)
  const previous = history.find(r => r.id === run.id)
  const rest = history.filter(r => r.id !== run.id)
  const capped: UploadRun = {
    ...run,
    // A rewrite after the colour-family step must not lose the pin or the stored rows.
    pinned: run.pinned ?? previous?.pinned,
    failedRows: (run.failedRows ?? previous?.failedRows ?? []).slice(0, ROWS_CAP),
    failedRowsTruncated: (run.failedRows ?? previous?.failedRows ?? []).length > ROWS_CAP,
  }
  await write(client, shopId, trim([capped, ...rest]))
  await mirrorRun(capped, true)
}

/** Lister database copy: one job_runs row per run (same id the backfill derived) + its rows. */
async function mirrorRun(run: UploadRun, withRows = false): Promise<void> {
  const { products, failedRows, ...rest } = run
  const runId = await upsertRun('upload', run.id, {
    status: runStatus(run.created + run.partial, run.failed), startedAt: run.ts,
    summary: { source: `mf:upload_history:${run.id}`, ...rest, actor: run.user }, actor: run.user,
  })
  if (!withRows) return
  const sheet = new Map((failedRows ?? []).map(f => [f.row, f.data]))
  await upsertUploadRows(runId, products.map(p => ({
    row: p.row, status: p.status, error: p.issues?.join('; ') || null, raw: { ...p, ...(sheet.has(p.row) ? { sheet: sheet.get(p.row) } : {}) },
  })))
}

export async function updateUploadRun(client: ShopifyClient, id: string, patch: Partial<UploadRun>): Promise<UploadRun | null> {
  const { shopId, history } = await readUploadHistory(client)
  const i = history.findIndex(r => r.id === id)
  if (i < 0) return null
  const next = [...history]
  next[i] = { ...next[i], ...patch }
  await write(client, shopId, next)
  await mirrorRun(next[i])
  return next[i]
}
