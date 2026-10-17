import type { ShopifyClient } from '@/lib/shopify-client'

/**
 * The SAADAA launch list — shop metafield custom.launch_order_tags (JSON array).
 *
 * Two things on the live store read it (owner, 16–17 Oct 2026):
 *   1. Flow "Tag orders with launch products" — tags an order with `tag` when it was created inside
 *      start .. start + days (IST) and holds a line whose SKU starts with one of `codes`.
 *   2. sections/main-product.liquid — the "NEW LAUNCH" label on the first photo, start .. start + label_days.
 * Both switch themselves off, so old entries can stay. Setup: theme repo docs/flow-launch-order-tags.md.
 */
export const NAMESPACE = 'custom'
export const KEY = 'launch_order_tags'

export interface LaunchEntry {
  name: string
  /** SKU prefixes — a style code (SDARP) covers every colour, a colour code (SDAWCGG) one colour. */
  codes: string[]
  tag: string
  /** Launch day, YYYY-MM-DD, India time. */
  start: string
  days: number
  label_days: number
}

const DAY = 86_400_000
export const DEFAULT_DAYS = 30
export const DEFAULT_LABEL_DAYS = 7
export const CODE = /^S[DMU][A-Z0-9]{2,10}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** 00:00 IST on a YYYY-MM-DD day, as epoch ms. */
export const istMidnight = (day: string) => new Date(`${day}T00:00:00+05:30`).getTime()
/** Today's date in IST, YYYY-MM-DD. */
export const todayIST = (now = Date.now()) => new Date(now + 330 * 60_000).toISOString().slice(0, 10)
/** "15 Oct 2026" for an epoch ms, read in IST. */
export const fmtDay = (ms: number) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })

/** "New Launch Products October 2026" for a launch day. */
export function defaultTag(start: string): string {
  const d = DATE.test(start) ? new Date(`${start}T12:00:00+05:30`) : new Date()
  return `New Launch Products ${d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}`
}

/** Lenient read of the stored JSON: bad value → [], numbers defaulted the way the Flow and theme default them. */
export function parseLaunches(raw: string | null | undefined): LaunchEntry[] {
  let v: unknown
  try { v = JSON.parse(raw || '[]') } catch { return [] }
  if (!Array.isArray(v)) return []
  return v.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object').map(e => ({
    name: String(e.name ?? ''),
    codes: Array.isArray(e.codes) ? e.codes.map(c => String(c).toUpperCase()) : [],
    tag: String(e.tag ?? ''),
    start: String(e.start ?? ''),
    days: Number(e.days) || DEFAULT_DAYS,
    label_days: Number(e.label_days) || DEFAULT_LABEL_DAYS,
  }))
}

/** Field order of the stored JSON (matches what the owner wrote by hand). */
export const serialize = (list: LaunchEntry[]) =>
  JSON.stringify(list.map(e => ({ name: e.name, codes: e.codes, tag: e.tag, start: e.start, days: e.days, label_days: e.label_days })))

/** Shape checks for one entry (SKU existence is checked against Shopify by the route). Empty = valid. */
export function validateLaunch(e: LaunchEntry): string[] {
  const errs: string[] = []
  if (!e.name.trim()) errs.push('Name is required')
  if (!e.codes.length) errs.push('Add at least one code')
  const bad = e.codes.filter(c => !CODE.test(c))
  if (bad.length) errs.push(`Not a SKU prefix: ${bad.join(', ')} (SD/SM/SU + 2–10 letters/digits)`)
  if (new Set(e.codes).size !== e.codes.length) errs.push('A code is listed twice')
  if (!e.tag.trim()) errs.push('Order tag is required')
  if (e.tag.includes(',')) errs.push('Order tag cannot contain a comma (the Flow joins tags with commas)')
  if (!DATE.test(e.start) || Number.isNaN(istMidnight(e.start))) errs.push('Start must be a date (YYYY-MM-DD)')
  if (!Number.isInteger(e.days) || e.days < 1 || e.days > 120) errs.push('Days must be a whole number 1–120')
  if (!Number.isInteger(e.label_days) || e.label_days < 0 || e.label_days > e.days) errs.push('Label days must be 0 to the tagging days')
  return errs
}

const describe = (e: LaunchEntry) =>
  `${e.codes.join(', ')} · tag "${e.tag}" · from ${e.start} · ${e.days} days · label ${e.label_days} days`

/** One plain line per change, entries matched by name (pure — tested). Feeds the change log. */
export function diffLaunches(before: LaunchEntry[], after: LaunchEntry[]): string[] {
  const out: string[] = []
  const old = new Map(before.map(e => [e.name, e]))
  const fields: [keyof LaunchEntry, string][] = [['codes', 'codes'], ['tag', 'tag'], ['start', 'start'], ['days', 'days'], ['label_days', 'label days']]
  for (const e of after) {
    const b = old.get(e.name)
    old.delete(e.name)
    if (!b) { out.push(`Added "${e.name}": ${describe(e)}`); continue }
    for (const [k, label] of fields) {
      const show = (v: LaunchEntry[keyof LaunchEntry]) => (Array.isArray(v) ? v.join(', ') : String(v))
      if (show(b[k]) !== show(e[k])) out.push(`"${e.name}" ${label}: ${show(b[k])} → ${show(e[k])}`)
    }
  }
  for (const b of old.values()) out.push(`Removed "${b.name}": ${describe(b)}`)
  return out
}

export type Phase ='upcoming' | 'live' | 'ended'
export interface WindowState { phase: Phase; start: number; end: number; daysLeft: number; startsIn: number }

/** One window from launch day 00:00 IST for `days` days. daysLeft is whole days, as /launch prints it. */
export function windowOf(start: string, days: number, now = Date.now()): WindowState {
  const s = istMidnight(start)
  const end = s + days * DAY
  const phase: Phase = now < s ? 'upcoming' : now >= end ? 'ended' : 'live'
  return { phase, start: s, end, daysLeft: Math.max(0, Math.floor((end - now) / DAY)), startsIn: Math.max(0, Math.ceil((s - now) / DAY)) }
}

export const tagWindow = (e: LaunchEntry, now = Date.now()) => windowOf(e.start, e.days, now)
export const labelWindow = (e: LaunchEntry, now = Date.now()) => windowOf(e.start, e.label_days, now)

// ---------------------------------------------------------------- Shopify

export async function readLaunches(client: ShopifyClient): Promise<{ shopId: string; raw: string; launches: LaunchEntry[] }> {
  const d = await client.graphql<{ shop: { id: string; mf: { value: string } | null } }>(
    `{ shop { id mf: metafield(namespace: "${NAMESPACE}", key: "${KEY}") { value } } }`)
  const raw = d.shop.mf?.value ?? '[]'
  return { shopId: d.shop.id, raw, launches: parseLaunches(raw) }
}

export async function writeLaunches(client: ShopifyClient, shopId: string, list: LaunchEntry[]): Promise<void> {
  const d = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: shopId, namespace: NAMESPACE, key: KEY, type: 'json', value: serialize(list) }] })
  const errs = d.metafieldsSet.userErrors.map(u => u.message)
  if (errs.length) throw new Error(errs.join('; '))
}

/** Codes with no variant whose SKU starts with them — a typo would tag nothing, silently. */
export async function missingCodes(client: ShopifyClient, codes: string[]): Promise<string[]> {
  const out: string[] = []
  for (const c of codes) {
    const d = await client.graphql<{ productVariants: { nodes: { sku: string | null }[] } }>(
      `query($q: String!) { productVariants(first: 5, query: $q) { nodes { sku } } }`, { q: `sku:${c}*` })
    if (!d.productVariants.nodes.some(v => (v.sku ?? '').toUpperCase().startsWith(c))) out.push(c)
  }
  return out
}

export interface LaunchOrder { id: string; name: string; createdAt: string; tagged: boolean; codes: string[] }
export interface LaunchOrders { orders: LaunchOrder[]; total: number; tagged: number; untagged: number; pending: number; capped: boolean }

const ORDERS_PAGE = 250
const ORDERS_CAP = 2000
/** The Flow tags a few seconds after the order; anything this new is "pending", not "missed" (same as /launch). */
export const GRACE_MS = 10 * 60_000

/** Orders inside the tagging window that hold one of the codes, and whether each carries the tag. */
export async function launchOrders(client: ShopifyClient, e: LaunchEntry, now = Date.now()): Promise<LaunchOrders> {
  const w = tagWindow(e, now)
  const empty = { orders: [], total: 0, tagged: 0, untagged: 0, pending: 0, capped: false }
  if (w.phase === 'upcoming') return empty
  const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
  const byId = new Map<string, LaunchOrder>()
  let capped = false
  // One search per code: order search has no reliable OR across sku: terms, and a code can match orders the others don't.
  for (const code of e.codes) {
    const q = `sku:${code}* created_at:>='${iso(w.start)}' created_at:<'${iso(w.end)}'`
    let after: string | null = null
    let n = 0
    do {
      type Page = { orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: { id: string; name: string; createdAt: string; tags: string[] }[] } }
      const d: Page = await client.graphql<Page>(
        `query($q: String!, $a: String) { orders(first: ${ORDERS_PAGE}, after: $a, query: $q, sortKey: CREATED_AT, reverse: true) {
           pageInfo { hasNextPage endCursor } nodes { id name createdAt tags } } }`, { q, a: after })
      for (const o of d.orders.nodes) {
        const prev = byId.get(o.id)
        if (prev) { if (!prev.codes.includes(code)) prev.codes.push(code); continue }
        byId.set(o.id, { id: o.id, name: o.name, createdAt: o.createdAt, tagged: o.tags.includes(e.tag), codes: [code] })
      }
      n += d.orders.nodes.length
      after = d.orders.pageInfo.hasNextPage ? d.orders.pageInfo.endCursor : null
      if (after && n >= ORDERS_CAP) { capped = true; after = null }
    } while (after)
  }
  const orders = [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return summarize(orders, capped, now)
}

/** Counts (pure — tested). A missing tag on an order younger than GRACE_MS is pending, not untagged. */
export function summarize(orders: LaunchOrder[], capped: boolean, now = Date.now()): LaunchOrders {
  const fresh = (o: LaunchOrder) => now - new Date(o.createdAt).getTime() < GRACE_MS
  const tagged = orders.filter(o => o.tagged).length
  const pending = orders.filter(o => !o.tagged && fresh(o)).length
  return { orders, total: orders.length, tagged, pending, untagged: orders.length - tagged - pending, capped }
}

/** tagsAdd the launch tag to orders, ~20 aliased mutations a request. Returns userError messages. */
export async function tagOrders(client: ShopifyClient, tag: string, ids: string[]): Promise<string[]> {
  const errors: string[] = []
  for (let i = 0; i < ids.length; i += 20) {
    const chunk = ids.slice(i, i + 20)
    const body = chunk.map((id, j) => `m${j}: tagsAdd(id: ${JSON.stringify(id)}, tags: [${JSON.stringify(tag)}]) { userErrors { message } }`).join('\n')
    const d = await client.graphql<Record<string, { userErrors: { message: string }[] } | null>>(`mutation {\n${body}\n}`)
    chunk.forEach((id, j) => { for (const u of d[`m${j}`]?.userErrors ?? []) errors.push(`${id}: ${u.message}`) })
  }
  return errors
}
