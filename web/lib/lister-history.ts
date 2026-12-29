import type { ShopifyClient } from './shopify-client'

/**
 * Change history for every lister page that writes to Shopify and had none of its own
 * (Collections, PDP Cats, Customer Tagger, Master Hub, User Panel, Pre-Launch).
 *
 * One shop-level JSON metafield per area — `custom.lister_history_<area>` — newest first, the same
 * storage pattern as nav / pre-launch / colour-launch history. Shopify caps a JSON metafield near
 * 128 KB, so the oldest entries roll off past MAX_BYTES; the Google Sheet `change_log` tab (written by
 * the same logChange call) stays the permanent, complete record.
 *
 * Writes go through compareDigest so two people saving at once can't drop each other's entry.
 */

export const HISTORY_AREAS = {
  collections: 'Collections',
  pdp_categories: 'PDP Categories',
  customer_tags: 'Customer Tagger',
  product_master: 'Master Hub',
  users: 'User Panel',
  prelaunch: 'Pre-Launch',
  value_deals: 'Value Deals',
} as const

export type HistoryArea = keyof typeof HISTORY_AREAS

export function isHistoryArea(v: unknown): v is HistoryArea {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(HISTORY_AREAS, v)
}

export interface ListerHistoryEntry {
  id: string
  at: string          // ISO timestamp
  by: string          // who
  role: string
  action: string      // e.g. "Collection Metafields Updated"
  subjectId?: string  // e.g. a collection GID, so one collection can show just its own history
  subject?: string    // human label for the subject
  changes: string[]   // what changed, one line per change
  /** Image fields that changed: the old image(s) and the new one(s), as URLs captured at save time. */
  images?: HistoryImageChange[]
}

export interface HistoryImageChange {
  field: string       // e.g. "collection banner desktop"
  before: string[]
  after: string[]
}

const NAMESPACE = 'custom'
export const MAX_BYTES = 100_000
const MAX_CHANGES = 30
const MAX_LINE = 500
const MAX_IMAGE_FIELDS = 8
const MAX_IMAGES_PER_SIDE = 12

const CDN_IMAGE_URL = /https:\/\/cdn\.shopify\.com\/[^\s,|]+/g

/**
 * Entries saved before `images` existed only carry "<field>: <cdn url>" lines. Lift those lines into image
 * changes (after-only: the old image was never recorded) so the history view can show thumbnails.
 */
export function imagesFromChangeLines(changes: string[]): { images: HistoryImageChange[]; rest: string[] } {
  const images: HistoryImageChange[] = []
  const rest: string[] = []
  for (const line of changes) {
    const urls = line.match(CDN_IMAGE_URL)
    const colon = line.indexOf(': ')
    if (urls && colon > 0 && !line.slice(0, colon).includes('/')) images.push({ field: line.slice(0, colon).trim(), before: [], after: urls })
    else rest.push(line)
  }
  return { images, rest }
}

/** GIDs held by a file_reference ("gid://…") or list.file_reference ('["gid://…", …]') metafield value. */
export function parseFileRefs(value: string | null | undefined): string[] {
  const v = (value ?? '').trim()
  if (!v) return []
  if (v.startsWith('[')) {
    try {
      const arr: unknown = JSON.parse(v)
      return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string' && x.startsWith('gid://')) : []
    } catch {
      return []
    }
  }
  return v.startsWith('gid://') ? [v] : []
}

function cleanImages(images: HistoryImageChange[] | undefined): HistoryImageChange[] {
  const urls = (list: string[]) => (list ?? []).filter(u => typeof u === 'string' && /^https?:\/\//.test(u)).slice(0, MAX_IMAGES_PER_SIDE)
  return (images ?? [])
    .map(i => ({ field: String(i.field || 'image').slice(0, 80), before: urls(i.before), after: urls(i.after) }))
    .filter(i => i.before.length || i.after.length)
    .slice(0, MAX_IMAGE_FIELDS)
}

const keyFor = (area: HistoryArea) => `lister_history_${area}`

/** Clamp one entry so a single huge save can't eat the whole budget. */
export function normalizeEntry(e: Omit<ListerHistoryEntry, 'id' | 'at'> & Partial<Pick<ListerHistoryEntry, 'id' | 'at'>>): ListerHistoryEntry {
  const lines = (e.changes ?? []).map(c => String(c).trim()).filter(Boolean)
  const kept = lines.slice(0, MAX_CHANGES).map(c => (c.length > MAX_LINE ? `${c.slice(0, MAX_LINE - 1)}…` : c))
  if (lines.length > MAX_CHANGES) kept.push(`…and ${lines.length - MAX_CHANGES} more`)
  return {
    id: e.id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    at: e.at ?? new Date().toISOString(),
    by: e.by || 'Unknown',
    role: e.role || '',
    action: e.action,
    ...(e.subjectId ? { subjectId: e.subjectId } : {}),
    ...(e.subject ? { subject: e.subject } : {}),
    changes: kept,
    ...(cleanImages(e.images).length ? { images: cleanImages(e.images) } : {}),
  }
}

/** New entry on top, then drop from the old end until the JSON fits the byte budget. */
export function prependAndTrim(entries: ListerHistoryEntry[], entry: ListerHistoryEntry, maxBytes = MAX_BYTES): ListerHistoryEntry[] {
  const all = [entry, ...entries]
  let bytes = 2 // "[]"
  const out: ListerHistoryEntry[] = []
  for (const e of all) {
    const size = Buffer.byteLength(JSON.stringify(e), 'utf8') + (out.length ? 1 : 0)
    if (out.length && bytes + size > maxBytes) break
    out.push(e)
    bytes += size
  }
  return out
}

export function forSubject(entries: ListerHistoryEntry[], subjectId?: string | null): ListerHistoryEntry[] {
  return subjectId ? entries.filter(e => e.subjectId === subjectId) : entries
}

function parse(value: string | null | undefined): ListerHistoryEntry[] {
  if (!value) return []
  try {
    const v: unknown = JSON.parse(value)
    return Array.isArray(v) ? (v.filter(x => x && typeof x === 'object' && typeof (x as ListerHistoryEntry).at === 'string') as ListerHistoryEntry[]) : []
  } catch {
    return []
  }
}

async function load(client: ShopifyClient, area: HistoryArea) {
  const data = await client.graphql<{ shop: { id: string; metafield: { value: string; compareDigest: string } | null } }>(
    `query ListerHistory($key: String!) { shop { id metafield(namespace: "${NAMESPACE}", key: $key) { value compareDigest } } }`,
    { key: keyFor(area) },
  )
  return { shopId: data.shop.id, digest: data.shop.metafield?.compareDigest ?? null, entries: parse(data.shop.metafield?.value) }
}

export async function readListerHistory(client: ShopifyClient, area: HistoryArea, subjectId?: string | null): Promise<ListerHistoryEntry[]> {
  return forSubject((await load(client, area)).entries, subjectId)
}

export async function appendListerHistory(
  client: ShopifyClient,
  area: HistoryArea,
  entry: Omit<ListerHistoryEntry, 'id' | 'at'>,
): Promise<void> {
  const next = normalizeEntry(entry)
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await load(client, area)
    const value = JSON.stringify(prependAndTrim(current.entries, next))
    const res = await client.graphql<{ metafieldsSet: { userErrors: { code: string; message: string }[] } }>(
      `mutation ListerHistorySave($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { code message } } }`,
      { m: [{ ownerId: current.shopId, namespace: NAMESPACE, key: keyFor(area), type: 'json', value, compareDigest: current.digest }] },
    )
    const errors = res.metafieldsSet.userErrors
    if (!errors.length) return
    // Someone else wrote in between — reload and retry; anything else is a real failure.
    if (!errors.some(e => e.code === 'STALE_OBJECT' || /digest|stale|changed/i.test(e.message))) {
      throw new Error(errors.map(e => e.message).join('; '))
    }
  }
  throw new Error('History busy — entry not recorded after 3 attempts')
}
