// One-off load of the "₹5,000+ customers" tables (supabase/migrations/20261008150000_gift_card_customers.sql).
// Run by hand from web/ with Node 24 (it strips the types of the lib/*.ts files imported below):
//   node scripts/load-gift-card-customers.mjs --dry              read everything, write nothing, print the summary
//   node scripts/load-gift-card-customers.mjs                    the real load
//   --limit N    only the first N candidates; their orders are read per customer instead of the bulk export
// Env: web/.env.local, overridden by the shell. SHOPIFY_STORE, SHOPIFY_ACCESS_TOKEN, SHOPIFY_API_VERSION; a real load also
// needs SUPABASE_PRODUCT_LISTER_URL + PRODUCT_LISTER_SERVICE_ROLE_KEY. No secret is printed.
// Shopify is only read (bulkOperationRunQuery is a read-only export). Every write is an upsert, so a re-run is safe; a
// finished bulk export younger than 24 h is reused instead of starting another one (a --dry run's export feeds the real run).
// Steps: candidates = customer segment `amount_spent > 5000` → orders (bulk export, streamed) of those customers →
// gift_card_customers + gift_card_customer_orders → recompute_gift_card_customers → jobs.state for the nightly.
import { readFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { createInterface } from 'node:readline'
import { createClient } from '@supabase/supabase-js'
import { initialName } from '../lib/giftcards-format.ts'
import {
  BULK_ORDERS_QUERY, CANDIDATE_MIN, CANDIDATE_SEGMENT, ORDER_FIELDS, bulkOrders, customerRow, fromNode, orderRow,
} from '../lib/gift-card-customers.ts'

const args = process.argv.slice(2)
const DRY = args.includes('--dry')
const LIMIT = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : null
if (LIMIT !== null && !(LIMIT > 0)) throw new Error('--limit needs a number')

const fileEnv = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n')
  .map(l => /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(l.trim())).filter(Boolean).map(m => [m[1], m[2].trim().replace(/^["']|["']$/g, '')]))
const env = k => process.env[k] || fileEnv[k] || ''
const need = ['SHOPIFY_STORE', 'SHOPIFY_ACCESS_TOKEN', ...(DRY ? [] : ['SUPABASE_PRODUCT_LISTER_URL', 'PRODUCT_LISTER_SERVICE_ROLE_KEY'])].filter(k => !env(k))
if (need.length) { console.error(`Missing ${need.join(', ')} (web/.env.local or the shell)`); process.exit(1) }

const GQL = `https://${env('SHOPIFY_STORE')}/admin/api/${env('SHOPIFY_API_VERSION') || '2025-10'}/graphql.json`
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function gql(query, variables = {}) {
  for (let i = 0; ; i++) {
    const r = await fetch(GQL, { method: 'POST', headers: { 'X-Shopify-Access-Token': env('SHOPIFY_ACCESS_TOKEN'), 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) })
    const j = r.status === 429 ? null : await r.json().catch(() => null)
    if ((r.status === 429 || j?.errors?.some(e => e.extensions?.code === 'THROTTLED')) && i < 8) { await sleep(2000 * (i + 1)); continue }
    if (!r.ok || !j || j.errors) throw new Error(`Shopify ${r.status}: ${JSON.stringify(j?.errors ?? '').slice(0, 300)}`)
    return j.data
  }
}

const db = DRY ? null : createClient(env('SUPABASE_PRODUCT_LISTER_URL'), env('PRODUCT_LISTER_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
async function upsert(table, rows, onConflict) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from(table).upsert(rows.slice(i, i + 500), { onConflict })
    if (error) throw new Error(`${table}: ${error.message}`)
  }
}
const t0 = Date.now()
const log = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s]`, ...a)
const n = v => v.toLocaleString('en-IN')

if (db) {
  const { error } = await db.from('gift_card_customer_orders').select('order_gid', { head: true, count: 'exact' }).limit(1)
  if (error) { console.error(`Lister DB: ${error.message} — apply supabase/migrations/20261008150000_gift_card_customers.sql first`); process.exit(1) }
}

// ── 1. Candidates ────────────────────────────────────────────────────────────────────────────────
const cand = new Map()   // customer gid → { shopify, counted, reasons: Set }
const customerRows = []
for (let after = null, page = 0; ;) {
  const d = await gql(`query($q: String!, $a: String) { customerSegmentMembers(first: 250, after: $a, query: $q) {
    totalCount pageInfo { hasNextPage endCursor } edges { node { id firstName lastName amountSpent { amount } defaultAddress { city } } } } }`,
  { q: CANDIDATE_SEGMENT, a: after })
  const m = d.customerSegmentMembers
  for (const { node } of m.edges) {
    const c = { ...node, id: `gid://shopify/Customer/${node.id.split('/').pop()}` }
    if (cand.has(c.id) || (LIMIT && cand.size >= LIMIT)) continue
    cand.set(c.id, { shopify: Number(c.amountSpent.amount), counted: 0, reasons: new Set() })
    customerRows.push(customerRow(c, initialName(c.firstName, c.lastName)))
  }
  const last = !m.pageInfo.hasNextPage || (LIMIT && cand.size >= LIMIT)
  if (++page % 20 === 0 || last) log(`candidates ${n(cand.size)} of ${n(m.totalCount)}`)
  if (last) break
  after = m.pageInfo.endCursor
}
if (db) { await upsert('gift_card_customers', customerRows, 'customer_gid'); log(`stored ${n(customerRows.length)} customers`) }

// ── 2. Orders ────────────────────────────────────────────────────────────────────────────────────
const at = new Date().toISOString()
let since = at   // the nightly re-reads orders updated after this (minus an hour)
let kept = 0
const skipped = { test: 0, cancelled: 0, rto: 0, refunded: 0 }
let batch = []
async function flush() {
  if (db && batch.length) await upsert('gift_card_customer_orders', batch, 'order_gid')
  batch = []
}
async function take(o) {
  const row = orderRow(o, at), c = cand.get(row.customer_gid)
  kept++
  if (row.skip_reason) { skipped[row.skip_reason]++; if (row.total - row.refunded > 0) c.reasons.add(row.skip_reason) }
  c.counted += row.counted_amount
  batch.push(row)
  if (batch.length >= 500) await flush()
}

if (LIMIT) {
  let i = 0
  for (const id of cand.keys()) {
    for (let after = null; ;) {
      const d = await gql(`query($q: String!, $a: String) { orders(first: 250, after: $a, query: $q) { pageInfo { hasNextPage endCursor } nodes { ${ORDER_FIELDS} } } }`,
        { q: `customer_id:${id.split('/').pop()}`, a: after })
      for (const o of d.orders.nodes.map(fromNode)) if (o.customer?.id === id) await take(o)
      if (!d.orders.pageInfo.hasNextPage) break
      after = d.orders.pageInfo.endCursor
    }
    if (++i % 50 === 0) log(`orders of ${n(i)} customers read, ${n(kept)} orders`)
  }
} else {
  const BULK_Q = `{ currentBulkOperation(type: QUERY) { id status query url createdAt completedAt objectCount errorCode } }`
  const same = q => (q ?? '').replace(/\s+/g, ' ').trim() === BULK_ORDERS_QUERY.replace(/\s+/g, ' ').trim()
  let op = (await gql(BULK_Q)).currentBulkOperation
  const fresh = op && same(op.query) && op.status === 'COMPLETED' && Date.now() - Date.parse(op.createdAt) < 86_400_000
  if (op && ['CREATED', 'RUNNING', 'CANCELING'].includes(op.status) && !same(op.query)) {
    console.error(`Another bulk export is running for this app (${op.id}, ${op.status}): wait for it to finish, then run again`); process.exit(1)
  }
  if (fresh) log(`reusing the bulk export of ${op.createdAt} (${n(Number(op.objectCount))} objects)`)
  else if (!(op && same(op.query) && ['CREATED', 'RUNNING'].includes(op.status))) {
    const r = await gql(`mutation($q: String!) { bulkOperationRunQuery(query: $q) { bulkOperation { id status createdAt } userErrors { message } } }`, { q: BULK_ORDERS_QUERY })
    const e = r.bulkOperationRunQuery.userErrors
    if (e.length) { console.error(`Bulk export refused: ${e.map(x => x.message).join('; ')}`); process.exit(1) }
    log(`bulk export started (${r.bulkOperationRunQuery.bulkOperation.id}); Shopify takes a while for every order on the store`)
  } else log(`bulk export already running (${op.id}): waiting for it`)
  for (;;) {
    op = (await gql(BULK_Q)).currentBulkOperation
    if (op.status === 'COMPLETED') break
    if (!['CREATED', 'RUNNING'].includes(op.status)) { console.error(`Bulk export ${op.status} ${op.errorCode ?? ''}`); process.exit(1) }
    log(`bulk export ${op.status.toLowerCase()}: ${n(Number(op.objectCount))} objects so far`)
    await sleep(30_000)
  }
  since = op.createdAt
  log(`bulk export done: ${n(Number(op.objectCount))} objects; reading it`)
  if (op.url) {
    const res = await fetch(op.url)
    if (!res.ok || !res.body) throw new Error(`Download ${res.status}`)
    const g = bulkOrders(id => cand.has(id))
    let lines = 0
    for await (const line of createInterface({ input: Readable.fromWeb(res.body), crlfDelay: Infinity })) {
      const o = g.line(line)
      if (o) await take(o)
      if (++lines % 500_000 === 0) log(`${n(lines)} lines read, ${n(kept)} orders kept`)
    }
    const last = g.end()
    if (last) await take(last)
  }
}
await flush()
log(`orders kept: ${n(kept)}`)

// ── 3. Totals + the nightly's starting point ─────────────────────────────────────────────────────
if (db) {
  const ids = [...cand.keys()]
  for (let i = 0; i < ids.length; i += 1000) {
    const { error } = await db.rpc('recompute_gift_card_customers', { p_customers: ids.slice(i, i + 1000) })
    if (error) throw new Error(`recompute: ${error.message}`)
  }
  const { error } = await db.from('jobs').upsert({ key: 'nightly.gift_card_customers', title: '₹5,000+ customer tables', state: { from: since, sweepAt: null, cursor: null } }, { onConflict: 'key' })
  if (error) throw new Error(`jobs: ${error.message}`)
  log(`recomputed ${n(ids.length)} customers; the nightly starts from orders updated after ${since}`)
}

// ── Summary ──────────────────────────────────────────────────────────────────────────────────────
const all = [...cand.values()]
const over = all.filter(c => c.counted > CANDIDATE_MIN).length
const dropped = all.filter(c => c.shopify > CANDIDATE_MIN && c.counted <= CANDIDATE_MIN)
const by = r => dropped.filter(c => c.reasons.has(r)).length
console.log(`
${DRY ? 'DRY RUN — nothing written' : 'Loaded'}${LIMIT ? ` (first ${n(LIMIT)} candidates only)` : ''}
  candidates (Shopify amountSpent > ₹${n(CANDIDATE_MIN)}):  ${n(cand.size)}
  orders kept:                                    ${n(kept)}  (not counted: ${Object.entries(skipped).map(([k, v]) => `${k} ${n(v)}`).join(', ')})
  customers with counted > ₹${n(CANDIDATE_MIN)}:            ${n(over)}
  dropped to ≤ ₹${n(CANDIDATE_MIN)} by our rule:              ${n(dropped.length)}  (with RTO orders ${n(by('rto'))}, cancelled ${n(by('cancelled'))}, refunded ${n(by('refunded'))}; a customer can have several)
  time: ${Math.round((Date.now() - t0) / 1000)} s`)
