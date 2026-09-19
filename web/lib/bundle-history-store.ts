import { appendBundleHistory, describeBundleChange, type BundleHistoryEntry } from './bundle-history'
import { isBundleDraftShape, type BundleDraft } from './bundle-workspace'
import type { ShopifyClient } from './shopify-client'

const namespace = 'custom'
const maxHistoryBytes = 120_000
const keyFor = (id: string) => {
  const match = /^gid:\/\/shopify\/Metaobject\/(\d+)$/.exec(id)
  if (!match) throw new Error('Invalid bundle ID')
  return `bundle_history_${match[1]}`
}

function parse(value: string | null | undefined): BundleHistoryEntry[] {
  if (!value) return []
  const entries: unknown = JSON.parse(value)
  if (!Array.isArray(entries)) throw new Error('Bundle history is damaged; refusing to overwrite it')
  const valid = entries.every((entry): entry is BundleHistoryEntry => {
    if (!entry || typeof entry !== 'object') return false
    const x = entry as Record<string, unknown>
    return typeof x.at === 'string' && typeof x.by === 'string' && typeof x.parentId === 'string' &&
      Array.isArray(x.changes) && x.changes.every(c => typeof c === 'string') &&
      isBundleDraftShape(x.before) && isBundleDraftShape(x.after)
  })
  if (!valid) throw new Error('Bundle history contains invalid entries; refusing to overwrite it')
  return entries as BundleHistoryEntry[]
}

async function load(client: ShopifyClient, id: string) {
  const data = await client.graphql<{ shop: { id: string; metafield: { value: string; compareDigest: string } | null } }>(
    `query BundleHistory($key: String!) { shop { id metafield(namespace: "custom", key: $key) { value compareDigest } } }`,
    { key: keyFor(id) },
  )
  return { shopId: data.shop.id, digest: data.shop.metafield?.compareDigest ?? null,
    entries: parse(data.shop.metafield?.value) }
}

export async function readBundleHistory(client: ShopifyClient, id: string): Promise<BundleHistoryEntry[]> {
  return (await load(client, id)).entries
}

async function mutateHistory(client: ShopifyClient, id: string,
  change: (entries: BundleHistoryEntry[]) => BundleHistoryEntry[]): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await load(client, id)
    const changed = change(current.entries)
    if (changed === current.entries) return false
    const entries = changed
    // Shopify JSON metafields cap at 128KB. Never discard audit records to make room.
    if (Buffer.byteLength(JSON.stringify(entries), 'utf8') > maxHistoryBytes) {
      throw new Error('Bundle history is full; no changes made. Ask an admin to set up a verified archive.')
    }
    const result = await client.graphql<{ metafieldsSet: { userErrors: { code: string; message: string }[] } }>(
      `mutation BundleHistorySave($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) { userErrors { code message } }
      }`,
      { metafields: [{ ownerId: current.shopId, namespace, key: keyFor(id), type: 'json',
        value: JSON.stringify(entries), compareDigest: current.digest }] },
    )
    const errors = result.metafieldsSet.userErrors
    if (!errors.length) return true
    if (errors.every(e => e.code === 'STALE_OBJECT')) continue
    throw new Error(errors.map(e => e.message).join('; '))
  }
  throw new Error('Bundle history changed during save; retry history recording')
}

export async function recordBundleEdit(
  client: ShopifyClient, id: string,
  edit: { by: string; email: string; parentId: string; before: BundleDraft; after: BundleDraft;
    partial?: boolean; auditId?: string; status?: BundleHistoryEntry['status'] },
): Promise<boolean> {
  return mutateHistory(client, id, entries => {
    // ponytail: ten-minute lease prevents concurrent edits; old pending attempts stay visible for manual review.
    if (edit.status === 'pending' && entries.some(entry => entry.status === 'pending' &&
        Date.now() - Date.parse(entry.at) < 10 * 60 * 1000)) {
      throw new Error('Another bundle edit is in progress. Reopen History and retry shortly.')
    }
    return appendBundleHistory(entries, edit)
  })
}

export async function finalizeBundleEdit(
  client: ShopifyClient, id: string, auditId: string, after: BundleDraft,
  status: 'saved' | 'partial' | 'failed',
): Promise<void> {
  const updated = await mutateHistory(client, id, entries => {
    const index = entries.findIndex(entry => entry.auditId === auditId)
    if (index < 0) throw new Error('Pending bundle history entry is missing')
    const entry = entries[index]
    const next = entries.slice()
    next[index] = { ...entry, status, after: structuredClone(after),
      changes: describeBundleChange(entry.before, after), partial: status === 'partial' }
    return next
  })
  if (!updated) throw new Error('Bundle history finalization did not save')
}
