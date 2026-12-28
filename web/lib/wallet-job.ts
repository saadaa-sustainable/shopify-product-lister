import type { ShopifyClient } from '@/lib/shopify-client'
import { busyMessage, walletDb } from '@/lib/wallet'
import { HISTORY_KEY, HISTORY_NS, contactHint, expiresAtIso, historyLine, identify, mergeHistory, money, shortName, type Direction } from '@/lib/wallet-rules'

/** Big wallet sheets as Shopify bulk operations (migration 20261215090000_wallet_bulk_job.sql).
 *
 *  A row-by-row sheet makes ~6 Shopify calls per row (about 1.5 rows a second, ~18 h for 1 lakh). A job instead:
 *    resolve  one bulk QUERY of every customer (id, email, phone, name, store credit, customer-page history) →
 *             each row's phone/email becomes a customer id; deducts are checked against balance + this sheet's adds
 *             (a sheet of up to DIRECT_MAX customer IDs reads just those customers with normal queries instead)
 *    lines    ledger lines made in SQL (wallet_job_make_lines), idempotency key '<batch>:<row>'
 *    credit   one bulk MUTATION storeCreditAccountCredit (notify: false), results applied in SQL (wallet_job_apply)
 *    debit    the same with storeCreditAccountDebit (after credits, so a sheet can add then deduct)
 *    history  one bulk MUTATION metafieldsSet: the customer-page history (lister.store_credit_log) with this sheet's lines
 *  advanceJob() moves it one step and returns; the page (and the wallet-jobs cron) call it again until done. Shopify
 *  runs the bulk operations on its side, so nothing has to stay open. A line Shopify gave no answer for stays pending
 *  and the nightly wallet sync finds it in the Shopify history or sends it again, as for single lines.
 *  Known gap: a single add/deduct for the same customer while the job runs can be missing from that customer's
 *  history line until their next single add/deduct (the ledger and balance are unaffected). */

export const JOB_MIN_ROWS = 300 // sheets with more ready rows than this run as a job

const fail = (what: string, e: { message: string } | null) => { if (e) throw new Error(`${what}: ${e.message}`) }
type Db = ReturnType<typeof walletDb>
type UserError = { field?: string[] | null; message: string }

export const CUSTOMERS_QUERY = `{ customers { edges { node { id email phone firstName lastName displayName
  metafield(namespace: "${HISTORY_NS}", key: "${HISTORY_KEY}") { value }
  storeCreditAccounts { edges { node { id balance { amount currencyCode } } } } } } } }`

/** Sheets naming up to this many customers, all by Shopify customer ID, skip the whole-store read. */
export const DIRECT_MAX = 2000
const DIRECT_CHUNK = 50
const CUSTOMERS_BY_ID_QUERY = `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Customer { id email phone firstName lastName displayName
  metafield(namespace: "${HISTORY_NS}", key: "${HISTORY_KEY}") { value }
  storeCreditAccounts(first: 10) { edges { node { id balance { amount currencyCode } } } } } } }`
interface DirectCustomer { id: string; storeCreditAccounts?: { edges: { node: { id: string; balance: unknown } }[] }; [k: string]: unknown }

/** The customer IDs to read one by one, or null when the sheet needs the whole-store read (a phone or email row, or too many). */
export function directIds(wanted: Set<string>): string[] | null {
  const ids = [...wanted]
  return ids.length > 0 && ids.length <= DIRECT_MAX && ids.every(k => k.startsWith('gid://shopify/Customer/')) ? ids : null
}

/** Feeds a customer from a normal query into the collector in the bulk file's shape (customer, then its accounts). */
export function addDirect(col: ReturnType<typeof customerCollector>, n: DirectCustomer) {
  const { storeCreditAccounts, ...cust } = n
  col.add(cust)
  for (const e of storeCreditAccounts?.edges ?? []) col.add({ __parentId: n.id, id: e.node.id, balance: e.node.balance })
}

const CREDIT_MUTATION =`mutation($id: ID!, $input: StoreCreditAccountCreditInput!) { storeCreditAccountCredit(id: $id, creditInput: $input) {
  storeCreditAccountTransaction { id balanceAfterTransaction { amount } account { id } } userErrors { field message } } }`
const DEBIT_MUTATION = `mutation($id: ID!, $input: StoreCreditAccountDebitInput!) { storeCreditAccountDebit(id: $id, debitInput: $input) {
  storeCreditAccountTransaction { ... on StoreCreditAccountDebitTransaction { id } balanceAfterTransaction { amount } account { id } } userErrors { field message } } }`
const HISTORY_MUTATION = `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { field message } } }`

// ── Pure parts (tested in lib/__tests__/wallet-job.test.ts) ───────────────────────────────────────

export interface ShopCust { id: string; email: string | null; phone: string | null; name: string; contact: string; log: string | null; balance: number; accountId: string | null }
export interface SheetRow { row_no: number; raw: Record<string, string>; customer_gid: string | null; direction: Direction; amount: number }
export interface Resolved { row_no: number; customer_gid: string | null; display_name: string | null; problem: string | null; prior_log: string | null }

/** What the sheet asks for: customer ids, emails (lower case) and phones (+91…), as identify() reads them. */
export function wantedKeys(rows: SheetRow[]): Set<string> {
  const keys = new Set<string>()
  for (const r of rows) {
    if (r.customer_gid) { keys.add(r.customer_gid); continue }
    const who = identify(r.raw.phone_or_email ?? '')
    if (who) keys.add(who.value)
  }
  return keys
}

/** Streams a customers bulk-query file, keeping only customers the sheet names (by id, email or phone). */
export function customerCollector(wanted: Set<string>) {
  const byId = new Map<string, ShopCust>()
  const add = (o: Record<string, unknown>) => {
    if (typeof o.__parentId === 'string') { // a store credit account line, right after its customer
      const c = byId.get(o.__parentId)
      const bal = o.balance as { amount: string; currencyCode: string } | undefined
      if (c && bal?.currencyCode === 'INR') { c.balance = money(bal.amount); c.accountId = o.id as string }
      return
    }
    const id = o.id as string, email = (o.email as string | null)?.toLowerCase() ?? null, phone = (o.phone as string | null) ?? null
    if (!wanted.has(id) && !(email && wanted.has(email)) && !(phone && wanted.has(phone))) return
    byId.set(id, {
      id, email, phone, name: shortName(o.firstName as string, o.lastName as string, (o.displayName as string) || 'Customer'),
      contact: contactHint(email, phone), log: (o.metafield as { value: string } | null)?.value ?? null, balance: 0, accountId: null,
    })
  }
  return { add, byId }
}

/** Each row → customer, or the problem to show. Deducts are checked per customer against Shopify balance + every add
 *  of this sheet (adds run first), in row order. The customer's current history rides on their first row. */
export function resolveRows(rows: SheetRow[], byId: Map<string, ShopCust>): Resolved[] {
  const index = new Map<string, string[]>()
  for (const c of byId.values()) for (const k of [c.id, c.email, c.phone]) if (k) index.set(k, [...(index.get(k) ?? []), c.id])
  const pick = (r: SheetRow): string | 'none' | 'many' => {
    const key = r.customer_gid ?? identify(r.raw.phone_or_email ?? '')?.value
    const ids = key ? [...new Set(index.get(key) ?? [])] : []
    return ids.length === 1 ? ids[0] : ids.length ? 'many' : 'none'
  }
  const picked = rows.map(r => ({ r, who: pick(r) }))
  const room = new Map<string, number>()
  for (const { r, who } of picked) if (r.direction === 'credit' && byId.has(who)) room.set(who, (room.get(who) ?? byId.get(who)!.balance) + r.amount)
  const seen = new Set<string>()
  return picked.sort((a, b) => a.r.row_no - b.r.row_no).map(({ r, who }) => {
    if (who === 'none') return { row_no: r.row_no, customer_gid: null, display_name: null, problem: 'No customer with this phone or email', prior_log: null }
    if (who === 'many') return { row_no: r.row_no, customer_gid: null, display_name: null, problem: 'More than one customer has this phone or email: use the Shopify customer ID', prior_log: null }
    const c = byId.get(who)!
    if (r.direction === 'debit') {
      const left = room.get(who) ?? c.balance
      if (r.amount > left) return { row_no: r.row_no, customer_gid: who, display_name: c.name, problem: `Deduct is more than the balance (₹${money(left)})`, prior_log: null }
      room.set(who, money(left - r.amount))
    }
    const first = !seen.has(who); seen.add(who)
    return { row_no: r.row_no, customer_gid: who, display_name: c.name, problem: null, prior_log: first ? c.log : null }
  })
}

export interface JobLine { customer_gid: string; amount: number; expires_on: string | null }
/** One JSONL line of variables for the credit or debit bulk mutation (by customer id: Shopify picks the INR account). */
export function mutationLine(direction: Direction, l: JobLine): string {
  const amount = { amount: Number(l.amount).toFixed(2), currencyCode: 'INR' }
  return JSON.stringify(direction === 'credit'
    ? { id: l.customer_gid, input: { creditAmount: amount, notify: false, ...(l.expires_on ? { expiresAt: expiresAtIso(l.expires_on) } : {}) } }
    : { id: l.customer_gid, input: { debitAmount: amount } })
}

export interface Applied { seq: number; ok: boolean; txn: string | null; after: number | null; account: string | null; error: string | null }
/** One line of a bulk mutation result file → what wallet_job_apply needs. */
export function parseResult(direction: Direction, line: string): Applied | null {
  if (!line.trim()) return null
  const o = JSON.parse(line) as { data?: Record<string, { storeCreditAccountTransaction: { id: string; balanceAfterTransaction: { amount: string }; account: { id: string } } | null; userErrors: UserError[] } | null>; errors?: UserError[]; __lineNumber?: number }
  if (typeof o.__lineNumber !== 'number') return null
  const p = o.data?.[direction === 'credit' ? 'storeCreditAccountCredit' : 'storeCreditAccountDebit']
  const t = p?.storeCreditAccountTransaction
  if (t) return { seq: o.__lineNumber, ok: true, txn: t.id, after: money(t.balanceAfterTransaction.amount), account: t.account.id, error: null }
  // no userErrors = Shopify did not say no (a top-level error, or no data): the outcome is unknown, the line stays pending
  if (!p?.userErrors.length) return null
  const why = p.userErrors.map(e => e.message).join('; ')
  return { seq: o.__lineNumber, ok: false, txn: null, after: null, account: null, error: why }
}

export type HistoryLineRow = Parameters<typeof historyLine>[0] & { customer_gid: string }
/** The customer-page history after this sheet: their history before it, with this sheet's lines on top (oldest first in). */
export function historyValues(prior: Map<string, string | null>, lines: HistoryLineRow[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const l of [...lines].sort((a, b) => Number(a.id) - Number(b.id)))
    out.set(l.customer_gid, mergeHistory(out.get(l.customer_gid) ?? prior.get(l.customer_gid) ?? null, historyLine(l)))
  return out
}

// ── Shopify bulk plumbing ─────────────────────────────────────────────────────────────────────────

/** Reads a JSONL file line by line without holding it whole. */
export async function streamLines(url: string, onLine: (line: string) => void): Promise<void> {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`Bulk file: HTTP ${res.status}`)
  const reader = res.body.getReader(), dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    buf += done ? dec.decode() : dec.decode(value, { stream: true })
    const parts = buf.split('\n'); buf = done ? '' : parts.pop() ?? ''
    for (const ln of parts) if (ln) onLine(ln)
    if (done) break
  }
}

interface BulkOp { id: string; status: string; url: string | null; partialDataUrl: string | null; objectCount: string; rootObjectCount: string; errorCode: string | null }
async function bulkOp(client: ShopifyClient, id: string): Promise<BulkOp | null> {
  const r = await client.graphql<{ node: BulkOp | null }>(`query($id: ID!) { node(id: $id) { ... on BulkOperation { id status url partialDataUrl objectCount rootObjectCount errorCode } } }`, { id })
  return r.node
}

/** Starts a bulk query; null + the reason when Shopify says another one is running. */
async function startQuery(client: ShopifyClient, query: string): Promise<{ id: string } | { busy: string }> {
  const r = await client.graphql<{ bulkOperationRunQuery: { bulkOperation: { id: string } | null; userErrors: UserError[] } }>(
    `mutation($q: String!) { bulkOperationRunQuery(query: $q) { bulkOperation { id } userErrors { field message } } }`, { q: query })
  const op = r.bulkOperationRunQuery.bulkOperation
  return op ? { id: op.id } : { busy: r.bulkOperationRunQuery.userErrors.map(e => e.message).join('; ') || 'Shopify did not start the read' }
}

/** Uploads the variables file and starts the bulk mutation. */
async function startMutation(client: ShopifyClient, mutation: string, jsonl: string): Promise<{ id: string } | { busy: string }> {
  const s = await client.graphql<{ stagedUploadsCreate: { stagedTargets: { url: string; parameters: { name: string; value: string }[] }[]; userErrors: UserError[] } }>(
    `mutation($input: [StagedUploadInput!]!) { stagedUploadsCreate(input: $input) { stagedTargets { url parameters { name value } } userErrors { field message } } }`,
    { input: [{ resource: 'BULK_MUTATION_VARIABLES', filename: 'wallet.jsonl', mimeType: 'text/jsonl', httpMethod: 'POST' }] })
  const target = s.stagedUploadsCreate.stagedTargets[0]
  if (!target) throw new Error(`Upload: ${s.stagedUploadsCreate.userErrors.map(e => e.message).join('; ')}`)
  const form = new FormData()
  for (const p of target.parameters) form.append(p.name, p.value)
  form.append('file', new Blob([jsonl], { type: 'text/jsonl' }), 'wallet.jsonl')
  const up = await fetch(target.url, { method: 'POST', body: form })
  if (!up.ok) throw new Error(`Upload: HTTP ${up.status} ${(await up.text()).slice(0, 200)}`)
  const path = target.parameters.find(p => p.name === 'key')?.value
  if (!path) throw new Error('Upload: no file key')
  const r = await client.graphql<{ bulkOperationRunMutation: { bulkOperation: { id: string } | null; userErrors: UserError[] } }>(
    `mutation($m: String!, $p: String!) { bulkOperationRunMutation(mutation: $m, stagedUploadPath: $p) { bulkOperation { id } userErrors { field message } } }`, { m: mutation, p: path })
  const op = r.bulkOperationRunMutation.bulkOperation
  return op ? { id: op.id } : { busy: r.bulkOperationRunMutation.userErrors.map(e => e.message).join('; ') || 'Shopify did not start the job' }
}

// ── The stage machine ─────────────────────────────────────────────────────────────────────────────

type Stage = 'resolve' | 'lines' | 'credit' | 'debit' | 'history' | 'done'
interface JobBatch { id: string; status: string; job_stage: Stage | null; job_op: string | null; created_by: string; confirmed_by: string | null }

async function save(c: Db, id: string, patch: Record<string, unknown>) {
  const { error } = await c.from('wallet_batches').update(patch).eq('id', id)
  fail('wallet_batches update', error)
}

/** All rows of the batch matching the filter, 1000 at a time (Supabase caps a read at 1000). */
export async function readAll<T>(c: Db, table: string, cols: string, filter: (q: any) => any, order: string): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await filter(c.from(table).select(cols)).order(order).range(from, from + 999)
    fail(`${table} read`, error)
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < 1000) return out
  }
}

async function inChunks<T>(items: T[], size: number, fn: (part: T[]) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) await fn(items.slice(i, i + size))
}

/** Marks a batch as a job (stage resolve) at confirm time. */
export async function startJob(id: string, actor: string): Promise<void> {
  const c = walletDb()
  const { error } = await c.from('wallet_batches').update({ status: 'running', mode: 'job', job_stage: 'resolve', job_op: null, job_note: 'Starting', confirmed_by: actor, started_at: new Date().toISOString() })
    .eq('id', id).eq('status', 'checked')
  if (error?.code === '23505') throw new Error(await busyMessage())
  fail('wallet_batches start', error)
}

/** Moves a running job forward as far as it can within `budgetMs` (each Shopify bulk operation is waited on across
 *  calls, never inside one). Returns the stage it reached. */
export async function advanceJob(client: ShopifyClient, id: string, budgetMs = 240_000): Promise<Stage | null> {
  const c = walletDb()
  const started = Date.now()
  for (;;) {
    const { data, error } = await c.from('wallet_batches').select('id,status,job_stage,job_op,created_by,confirmed_by').eq('id', id).single()
    fail('wallet_batches read', error)
    const b = data as JobBatch
    if (b.status !== 'running' || !b.job_stage || b.job_stage === 'done') return b.job_stage
    const moved = await step(client, c, b)
    if (!moved || Date.now() - started > budgetMs) return b.job_stage
  }
}

/** Moves the job only if nobody else moved it since `b` was read (the page and the cron may call at the same time):
 *  the update matches the stage and op it read. False = someone else got there first. */
async function claim(c: Db, b: JobBatch, patch: Record<string, unknown>): Promise<boolean> {
  let q = c.from('wallet_batches').update(patch).eq('id', b.id).eq('status', 'running').eq('job_stage', b.job_stage!)
  q = b.job_op ? q.eq('job_op', b.job_op) : q.is('job_op', null)
  const { data, error } = await q.select('id')
  fail('wallet_batches claim', error)
  return !!data?.length
}

/** Plain words for a failed start. Shopify asks each app to switch on bulk writes (and again after 31 idle days). */
export function startError(e: unknown, app = 'the Lister'): string {
  const m = e instanceof Error ? e.message : String(e)
  // the Lister talks to Shopify through another app's key, so name that app: it is where the switch lives
  if (/Access denied for bulkOperationRunMutation/i.test(m)) return `Waiting for Shopify: bulk writes are off for the app “${app}”. Turn on Bulk mutations in the Dev Dashboard (Apps → ${app} → Settings → Access requests); the job carries on by itself within 5 minutes`
  if (/Access denied for bulkOperationRunQuery/i.test(m)) return `Waiting for Shopify: bulk reads are off for the app “${app}”. Turn on Bulk queries in the Dev Dashboard (Apps → ${app} → Settings → Access requests); the job carries on by itself within 5 minutes`
  return `Could not start: ${m.slice(0, 200)}`
}

/** Starts a Shopify bulk operation under a lock, so two callers never start the same credit twice. */
async function startLocked(c: Db, client: ShopifyClient, b: JobBatch, type: 'QUERY' | 'MUTATION', start: () => Promise<{ id: string } | { busy: string }>, note: string, total: number | null = null): Promise<boolean> {
  const at = Date.now()
  if (!(await claim(c, b, { job_op: `lock:${at}` }))) return false
  try {
    const s = await start()
    await save(c, b.id, 'id' in s ? { job_op: s.id, job_note: note, job_done: 0, job_total: total } : { job_op: null, job_note: `Waiting: ${s.busy}` })
  } catch (e) {
    // No answer: Shopify may still have started it. Adopt a bulk operation of this type created since the lock, so a
    // retry never starts the same credits twice; otherwise nothing started and the next call tries again.
    const cur = await client.graphql<{ currentBulkOperation: { id: string; createdAt: string } | null; currentAppInstallation: { app: { title: string } } }>(
      `query($t: BulkOperationType!) { currentBulkOperation(type: $t) { id createdAt } currentAppInstallation { app { title } } }`, { t: type }).catch(() => null)
    const op = cur?.currentBulkOperation
    if (op && Date.parse(op.createdAt) >= at - 5000) await save(c, b.id, { job_op: op.id, job_note: note })
    else if (cur) await save(c, b.id, { job_op: null, job_note: startError(e, cur.currentAppInstallation?.app?.title) })
    // Shopify unreachable for the check too: the lock stays; after 15 minutes the job stops and asks for a check
  }
  return false
}

/** One step of the current stage; true when the job moved on (so the caller can go straight to the next). */
async function step(client: ShopifyClient, c: Db, b: JobBatch): Promise<boolean> {
  const next = (stage: Stage, note: string) => claim(c, b, { job_stage: stage, job_op: null, job_note: note, job_done: null, job_total: null })

  // another caller is starting a bulk operation right now
  if (b.job_op?.startsWith('lock:')) {
    if (Date.now() - Number(b.job_op.slice(5)) > 15 * 60_000)
      await save(c, b.id, { status: 'failed', finished_at: new Date().toISOString(), job_note: `Stopped while starting the ${b.job_stage} step: check Shopify bulk operations before running it again` })
    return false
  }

  // waiting on a Shopify bulk operation
  let op: BulkOp | null = null
  if (b.job_op) {
    op = await bulkOp(client, b.job_op)
    if (!op) {
      if (b.job_stage === 'resolve') return next('resolve', 'Shopify lost the customer read; starting it again')
      await save(c, b.id, { status: 'failed', finished_at: new Date().toISOString(), job_note: `Shopify cannot find the ${b.job_stage} job; lines stay pending for the nightly check` })
      return false
    }
    if (['CREATED', 'RUNNING', 'CANCELING'].includes(op.status)) {
      await save(c, b.id, { job_done: Number(b.job_stage === 'resolve' ? op.rootObjectCount : op.objectCount) || 0 }) // customers read, not their nested objects; lines done for mutations
      return false
    }
    if (b.job_stage === 'resolve' && op.status !== 'COMPLETED') {
      await save(c, b.id, { status: 'failed', finished_at: new Date().toISOString(), job_note: `Customer read ${op.status.toLowerCase()} (${op.errorCode ?? 'no code'})` })
      return false
    }
  }

  switch (b.job_stage) {
    case 'resolve': {
      const rows = await readAll<SheetRow>(c, 'wallet_batch_rows', 'row_no,raw,customer_gid,direction,amount',
        q => q.eq('batch_id', b.id).eq('check_state', 'ready').is('line_id', null), 'row_no')
      const wanted = wantedKeys(rows)
      const col = customerCollector(wanted)
      if (!op) {
        const ids = directIds(wanted)
        if (ids) {
          // a sheet of Shopify customer IDs: read just those customers (seconds), not every customer in the store (minutes)
          for (let i = 0; i < ids.length; i += DIRECT_CHUNK) {
            await save(c, b.id, { job_note: `Reading ${ids.length.toLocaleString('en-IN')} customers from Shopify`, job_done: i, job_total: ids.length })
            const r = await client.graphql<{ nodes: (DirectCustomer | null)[] }>(CUSTOMERS_BY_ID_QUERY, { ids: ids.slice(i, i + DIRECT_CHUNK) })
            for (const n of r.nodes) if (n?.id) addDirect(col, n)
          }
        } else {
          // the store's real customer count (no 10,000 cap) sizes the bar for this step, the longest one
          const n = await client.graphql<{ customersCount: { count: number } }>('{ customersCount(limit: null) { count } }').then(r => r.customersCount.count, () => null)
          return startLocked(c, client, b, 'QUERY', () => startQuery(client, CUSTOMERS_QUERY), 'Reading every customer from Shopify', n)
        }
      } else if (op.url) await streamLines(op.url, ln => col.add(JSON.parse(ln)))
      const resolved = resolveRows(rows.map(r => ({ ...r, amount: Number(r.amount) })), col.byId)
      const used = new Set(resolved.filter(r => !r.problem).map(r => r.customer_gid!))
      await inChunks([...used].map(g => col.byId.get(g)!), 1000, async part => {
        const { error } = await c.from('wallet_accounts').upsert(part.map(x => ({
          customer_gid: x.id, display_name: x.name, contact_hint: x.contact, ...(x.accountId ? { shopify_account_gid: x.accountId, balance: x.balance } : {}),
        })), { onConflict: 'customer_gid' })
        fail('wallet_accounts upsert', error)
      })
      await inChunks(resolved, 5000, async part => {
        const { error } = await c.rpc('wallet_job_set_rows', { p_batch: b.id, p_rows: part })
        fail('wallet_job_set_rows', error)
      })
      const left = resolved.filter(r => r.problem).length
      return next('lines', `${used.size.toLocaleString('en-IN')} customers found${left ? `, ${left.toLocaleString('en-IN')} rows left out` : ''}`)
    }
    case 'lines': {
      const { data: n, error } = await c.rpc('wallet_job_make_lines', { p_batch: b.id, p_actor: b.confirmed_by ?? b.created_by })
      fail('wallet_job_make_lines', error)
      if (await next('credit', `${Number(n).toLocaleString('en-IN')} ledger lines ready`)) return true
      // Stop pressed while the lines were being made: none of them was sent, close them all
      const { data: now, error: e2 } = await c.from('wallet_batches').select('status').eq('id', b.id).single()
      fail('wallet_batches read', e2)
      if (now?.status === 'cancelled') {
        const { error: e3 } = await c.from('wallet_lines').update({ status: 'failed', error: 'Sheet stopped before Shopify got this line' }).eq('batch_id', b.id).eq('status', 'pending')
        fail('wallet_lines close', e3)
      }
      return false
    }
    case 'credit':
    case 'debit': {
      const dir = b.job_stage
      const after = dir === 'credit' ? 'debit' : 'history'
      if (!op) {
        const rows = await readAll<{ job_seq: number; customer_gid: string; amount: number; expires_on: string | null }>(c, 'wallet_batch_rows', 'job_seq,customer_gid,amount,expires_on',
          q => q.eq('batch_id', b.id).eq('direction', dir).not('line_id', 'is', null), 'job_seq')
        if (!rows.length) return next(after, `No ${dir === 'credit' ? 'adds' : 'deducts'} in this sheet`)
        return startLocked(c, client, b, 'MUTATION', () => startMutation(client, dir === 'credit' ? CREDIT_MUTATION : DEBIT_MUTATION, rows.map(r => mutationLine(dir, r)).join('\n')),
          `Shopify is ${dir === 'credit' ? 'adding' : 'deducting'} ${rows.length.toLocaleString('en-IN')} lines`, rows.length)
      }
      const results: Applied[] = []
      const file = op.url ?? op.partialDataUrl
      if (file) await streamLines(file, ln => { const r = parseResult(dir, ln); if (r) results.push(r) })
      // a sync may have given one of these transactions to another line first: release it, or the apply hits the
      // unique shopify_txn_gid on every poll (100 ids at a time: they go in the URL, and 200 came to ~15 KB of a 16 KB limit)
      await inChunks(results.flatMap(r => (r.txn ? [r.txn] : [])), 100, async part => {
        const { error } = await c.from('wallet_lines').update({ status: 'pending', shopify_txn_gid: null, balance_after: null }).in('shopify_txn_gid', part).neq('source', 'shopify')
        fail('wallet_lines release', error)
      })
      await inChunks(results, 5000, async part => {
        const { error } = await c.rpc('wallet_job_apply', { p_batch: b.id, p_direction: dir, p_rows: part })
        fail('wallet_job_apply', error)
      })
      const ok = results.filter(r => r.ok).length
      await recount(c, b.id)
      return next(after, `${ok.toLocaleString('en-IN')} ${dir === 'credit' ? 'added' : 'deducted'}${results.length - ok ? `, ${(results.length - ok).toLocaleString('en-IN')} refused` : ''}${op.status !== 'COMPLETED' ? ` (Shopify job ${op.status.toLowerCase()}; the rest stay pending for the nightly check)` : ''}`)
    }
    case 'history': {
      if (!op) {
        const [lines, priors] = await Promise.all([
          readAll<HistoryLineRow>(c, 'wallet_lines', 'id,customer_gid,direction,kind,amount,reason,team_note,order_ref,expires_on,balance_after,actor,synced_at,created_at',
            q => q.eq('batch_id', b.id).eq('status', 'synced'), 'id'),
          readAll<{ customer_gid: string; prior_log: string }>(c, 'wallet_batch_rows', 'customer_gid,prior_log', q => q.eq('batch_id', b.id).not('prior_log', 'is', null), 'row_no'),
        ])
        const values = historyValues(new Map(priors.map(p => [p.customer_gid, p.prior_log])), lines.map(l => ({ ...l, amount: Number(l.amount), balance_after: l.balance_after == null ? null : Number(l.balance_after) })))
        if (!values.size) return finish(c, b, 'Done')
        const jsonl = [...values].map(([ownerId, value]) => JSON.stringify({ m: [{ ownerId, namespace: HISTORY_NS, key: HISTORY_KEY, type: 'multi_line_text_field', value }] })).join('\n')
        return startLocked(c, client, b, 'MUTATION', () => startMutation(client, HISTORY_MUTATION, jsonl), `Writing the history on ${values.size.toLocaleString('en-IN')} customer pages`, values.size)
      }
      return finish(c, b, op.status === 'COMPLETED' ? 'Done' : `Done; customer-page history ${op.status.toLowerCase()}`)
    }
    default: return false
  }
}

async function recount(c: Db, id: string) {
  const [{ count: done }, { count: failed }] = await Promise.all([
    c.from('wallet_lines').select('id', { count: 'exact', head: true }).eq('batch_id', id).eq('status', 'synced'),
    c.from('wallet_lines').select('id', { count: 'exact', head: true }).eq('batch_id', id).eq('status', 'failed'),
  ])
  await save(c, id, { rows_done: done ?? 0, rows_failed: failed ?? 0 })
}

async function finish(c: Db, b: JobBatch, note: string): Promise<boolean> {
  await recount(c, b.id)
  await claim(c, b, { status: 'done', job_stage: 'done', job_op: null, job_note: note, finished_at: new Date().toISOString() })
  return false
}

/** Running jobs, for the cron. */
export async function runningJobs(): Promise<string[]> {
  const { data, error } = await walletDb().from('wallet_batches').select('id').eq('status', 'running').eq('mode', 'job')
  fail('wallet_batches read', error)
  return (data ?? []).map(d => d.id as string)
}
