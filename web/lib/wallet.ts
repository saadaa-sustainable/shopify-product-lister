import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import type { ShopifyClient } from '@/lib/shopify-client'
import { requireListerDb } from '@/lib/lister-db'
import {
  HISTORY_KEY, HISTORY_NS, contactHint, jobHolds, expiresAtIso, expirySummary, fmtPhone, historyLine, isCustomerId, mergeHistory, matchPending, money, shortName, txnLine,
  canSendAgain, SEND_AGAIN_AFTER_MS, lineCode, type AdjustInput, type Direction, type ShopifyTxn,
} from '@/lib/wallet-rules'

/** Wallet = Shopify store credit with a ledger in the Lister DB (migration 20261214120000_wallet_store_credit.sql).
 *  Shopify is the truth for the balance; wallet_lines records who moved what and why.
 *
 *  A Lister add/deduct: insert a pending line (unique idempotency key: a double click or a retried request finds the
 *  same line) → storeCreditAccountCredit/Debit → line synced with the transaction id → account refreshed from
 *  Shopify. If the Shopify call fails without an answer the line stays pending; syncAccount() later finds the
 *  transaction if it went through (matchPending) and only then is it safe to send again (resendLine).
 *
 *  The wallet tables are not in lister-db.types.ts until `npm run db:types` runs after the migration, so this file
 *  uses an untyped client and its own row types. */

// ponytail: untyped until db:types regenerates with the wallet tables; swap to Database types then.
const wdb = () => requireListerDb() as unknown as SupabaseClient

export interface AccountRow {
  customer_gid: string; shopify_account_gid: string | null; display_name: string; contact_hint: string
  balance: number; expiring_30d: number; next_expiry_on: string | null; history_loaded_at: string | null
  last_line_at: string | null; synced_at: string | null
}
export interface LineRow {
  id: number; customer_gid: string; direction: Direction; kind: string; amount: number; balance_after: number | null
  expires_on: string | null; reason: string; order_ref: string | null; team_note: string | null
  source: 'lister' | 'bulk' | 'shopify'; batch_id: string | null; actor: string | null; idempotency_key: string
  status: 'pending' | 'synced' | 'failed'; shopify_txn_gid: string | null; error: string | null
  created_at: string; synced_at: string | null
}

/** numeric columns come back from PostgREST as strings */
const num = <T,>(r: T, ...keys: (keyof T & string)[]): T => {
  const o = r as Record<string, unknown>
  for (const k of keys) if (o[k] != null) o[k] = Number(o[k])
  return r
}
const fail = (what: string, e: { message: string } | null) => { if (e) throw new Error(`${what}: ${e.message}`) }

// ── Shopify ───────────────────────────────────────────────────────────────────────────────────────

const CUSTOMER_FIELDS = `id firstName lastName displayName email phone numberOfOrders
  storeCreditAccounts(first: 5) { nodes { id balance { amount currencyCode } } }`

export interface ShopCustomer {
  id: string; firstName: string | null; lastName: string | null; displayName: string; email: string | null; phone: string | null
  numberOfOrders: string; storeCreditAccounts: { nodes: { id: string; balance: { amount: string; currencyCode: string } }[] }
}
const inrAccount = (c: ShopCustomer) => c.storeCreditAccounts.nodes.find(a => a.balance.currencyCode === 'INR') ?? null

/** What the search list and picker show: full contacts (admin-only screen). */
export const customerCard = (c: ShopCustomer) => ({
  id: c.id, name: c.displayName || shortName(c.firstName, c.lastName), contact: contactHint(c.email, c.phone),
  email: c.email?.trim() || '', phone: fmtPhone(c.phone),
  orders: Number(c.numberOfOrders ?? 0), balance: money(inrAccount(c)?.balance.amount),
})

/** Shopify customer search: name, email, phone or customer id. */
export async function searchCustomers(client: ShopifyClient, q: string): Promise<ShopCustomer[]> {
  const t = q.trim()
  if (t.startsWith('gid://shopify/Customer/') || isCustomerId(t)) {
    const c = await getCustomer(client, t.startsWith('gid:') ? t : `gid://shopify/Customer/${t}`)
    return c ? [c] : []
  }
  const run = async (query: string) => (await client.graphql<{ customers: { nodes: ShopCustomer[] } }>(
    `query($q: String!) { customers(first: 8, query: $q, sortKey: RELEVANCE) { nodes { ${CUSTOMER_FIELDS} } } }`, { q: query })).customers.nodes
  if (/^\+?[\d\s-]{10,}$/.test(t)) return run(`phone:*${t.replace(/\D/g, '').slice(-10)}`)
  if (t.includes('@')) return run(`email:${JSON.stringify(t)}`)
  // Names: every word must start a first name, last name or email ("bharg" finds Bhargava). Fall back to Shopify's own search.
  const words = t.toLowerCase().split(/\s+/).map(w => w.replace(/[^\p{L}\p{N}._-]/gu, '')).filter(Boolean)
  const hits = words.length ? await run(words.map(w => `(first_name:${w}* OR last_name:${w}* OR email:${w}*)`).join(' AND ')) : []
  return hits.length ? hits : run(t)
}

export async function getCustomer(client: ShopifyClient, id: string): Promise<ShopCustomer | null> {
  const r = await client.graphql<{ customer: ShopCustomer | null }>(`query($id: ID!) { customer(id: $id) { ${CUSTOMER_FIELDS} } }`, { id })
  return r.customer
}

/** One customer for a sheet row: by id, or the only customer with that email / phone. */
export async function findCustomer(client: ShopifyClient, who: string): Promise<ShopCustomer | 'none' | 'many'> {
  if (who.startsWith('gid://')) return (await getCustomer(client, who)) ?? 'none'
  const q = who.includes('@') ? `email:${JSON.stringify(who)}` : `phone:${who}`
  const r = await client.graphql<{ customers: { nodes: ShopCustomer[] } }>(
    `query($q: String!) { customers(first: 2, query: $q) { nodes { ${CUSTOMER_FIELDS} } } }`, { q })
  const exact = r.customers.nodes.filter(c => (who.includes('@') ? c.email?.toLowerCase() === who : c.phone === who))
  return exact.length === 1 ? exact[0] : exact.length ? 'many' : 'none'
}

const TXN_FIELDS = `__typename amount { amount } balanceAfterTransaction { amount } createdAt event
  origin { ... on OrderTransaction { order { name } } }
  ... on StoreCreditAccountCreditTransaction { id expiresAt remainingAmount { amount } }
  ... on StoreCreditAccountDebitTransaction { id }
  ... on StoreCreditAccountDebitRevertTransaction { id }
  ... on StoreCreditAccountExpirationTransaction { creditTransaction { id } }`

/** Every transaction of a store credit account, oldest first. */
export async function accountTransactions(client: ShopifyClient, accountGid: string): Promise<{ balance: number; txns: ShopifyTxn[] }> {
  const txns: ShopifyTxn[] = []
  let after: string | null = null, balance = 0
  for (let page = 0; page < 50; page++) {
    const r: { storeCreditAccount: { balance: { amount: string }; transactions: { nodes: ShopifyTxn[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } | null } =
      await client.graphql(`query($id: ID!, $after: String) { storeCreditAccount(id: $id) { balance { amount }
        transactions(first: 100, after: $after) { nodes { ${TXN_FIELDS} } pageInfo { hasNextPage endCursor } } } }`, { id: accountGid, after })
    if (!r.storeCreditAccount) break
    balance = money(r.storeCreditAccount.balance.amount)
    txns.push(...r.storeCreditAccount.transactions.nodes)
    if (!r.storeCreditAccount.transactions.pageInfo.hasNextPage) break
    after = r.storeCreditAccount.transactions.pageInfo.endCursor
  }
  return { balance, txns: txns.sort((a, b) => a.createdAt.localeCompare(b.createdAt)) }
}

type UserError = { field: string[] | null; message: string; code: string | null }
interface MoveResult { ok: true; txnGid: string; balanceAfter: number; accountGid: string }

/** Adds credit (id = customer gid: Shopify opens the INR account on the first credit) or deducts it (id = the
 *  account). Throws when Shopify gives no answer (the write may or may not have happened); returns userErrors. */
export async function moveCredit(client: ShopifyClient, l: { direction: Direction; amount: number; expiresOn: string | null; customerGid: string; accountGid: string | null }): Promise<MoveResult | { ok: false; error: string }> {
  const back = `amount { amount } balanceAfterTransaction { amount } account { id }`
  if (l.direction === 'credit') {
    const r = await client.graphql<{ storeCreditAccountCredit: { storeCreditAccountTransaction: { id: string; balanceAfterTransaction: { amount: string }; account: { id: string } } | null; userErrors: UserError[] } }>(
      `mutation($id: ID!, $input: StoreCreditAccountCreditInput!) { storeCreditAccountCredit(id: $id, creditInput: $input) {
        storeCreditAccountTransaction { id ${back} } userErrors { field message code } } }`,
      { id: l.customerGid, input: { creditAmount: { amount: l.amount.toFixed(2), currencyCode: 'INR' }, notify: false, ...(l.expiresOn ? { expiresAt: expiresAtIso(l.expiresOn) } : {}) } })
    const p = r.storeCreditAccountCredit
    if (p.userErrors.length || !p.storeCreditAccountTransaction) return { ok: false, error: p.userErrors.map(e => e.message).join('; ') || 'Shopify did not add the credit' }
    const t = p.storeCreditAccountTransaction
    return { ok: true, txnGid: t.id, balanceAfter: money(t.balanceAfterTransaction.amount), accountGid: t.account.id }
  }
  if (!l.accountGid) return { ok: false, error: 'This customer has no store credit to deduct' }
  const r = await client.graphql<{ storeCreditAccountDebit: { storeCreditAccountTransaction: { id: string; balanceAfterTransaction: { amount: string }; account: { id: string } } | null; userErrors: UserError[] } }>(
    `mutation($id: ID!, $input: StoreCreditAccountDebitInput!) { storeCreditAccountDebit(id: $id, debitInput: $input) {
      storeCreditAccountTransaction { ... on StoreCreditAccountDebitTransaction { id } ${back} } userErrors { field message code } } }`,
    { id: l.accountGid, input: { debitAmount: { amount: l.amount.toFixed(2), currencyCode: 'INR' } } })
  const p = r.storeCreditAccountDebit
  if (p.userErrors.length || !p.storeCreditAccountTransaction) return { ok: false, error: p.userErrors.map(e => e.message).join('; ') || 'Shopify did not deduct the credit' }
  const t = p.storeCreditAccountTransaction
  return { ok: true, txnGid: t.id, balanceAfter: money(t.balanceAfterTransaction.amount), accountGid: t.account.id }
}

// ── Ledger ────────────────────────────────────────────────────────────────────────────────────────

/** Makes sure the customer has a wallet_accounts row (the ledger points at it). */
export async function ensureAccount(c: ShopCustomer): Promise<AccountRow> {
  const acct = inrAccount(c)
  const row = { customer_gid: c.id, display_name: shortName(c.firstName, c.lastName, c.displayName || 'Customer'), contact_hint: contactHint(c.email, c.phone), ...(acct ? { shopify_account_gid: acct.id, balance: money(acct.balance.amount) } : {}) }
  const { data, error } = await wdb().from('wallet_accounts').upsert(row, { onConflict: 'customer_gid' }).select().single()
  fail('wallet_accounts upsert', error)
  return num(data as AccountRow, 'balance', 'expiring_30d')
}

/** Reads the account's Shopify history into the ledger: links pending Lister lines to the transaction that carried
 *  them, adds what happened in Shopify (spent at checkout, expired, reverted, credit added there) and refreshes the
 *  balance + expiry figures. Safe to run any time. */
export async function syncAccount(client: ShopifyClient, customerGid: string): Promise<AccountRow | null> {
  const c = wdb()
  const { data: acct, error } = await c.from('wallet_accounts').select('*').eq('customer_gid', customerGid).maybeSingle()
  fail('wallet_accounts read', error)
  if (!acct) return null
  let accountGid: string | null = acct.shopify_account_gid
  if (!accountGid) {
    const cust = await getCustomer(client, customerGid)
    accountGid = cust ? inrAccount(cust)?.id ?? null : null
  }
  const now = new Date().toISOString()
  if (!accountGid) {
    const { data } = await c.from('wallet_accounts').update({ synced_at: now }).eq('customer_gid', customerGid).select().single()
    return data as AccountRow
  }
  const { balance, txns } = await accountTransactions(client, accountGid)
  const lines = txns.map(txnLine)

  const { data: known, error: e2 } = await c.from('wallet_lines').select('id,direction,amount,status,created_at,synced_at,batch_id,shopify_txn_gid,idempotency_key').eq('customer_gid', customerGid)
  fail('wallet_lines read', e2)
  const claimed = new Set<string>()
  for (const k of known ?? []) { if (k.shopify_txn_gid) claimed.add(k.shopify_txn_gid); claimed.add(k.idempotency_key) }
  const unclaimed = lines.filter(l => !claimed.has(l.key) && !(l.txnGid && claimed.has(l.txnGid)))

  // pending Lister lines whose Shopify write went through
  // (never a failed line: Shopify refused it, so any transaction is another line's)
  const waiting = (known ?? []).filter(k => k.status === 'pending' && !k.shopify_txn_gid)
  const sheets = [...new Set(waiting.map(k => k.batch_id).filter(Boolean))]
  const until = new Map<string, number>()
  if (sheets.length) {
    const { data: b, error: e4 } = await c.from('wallet_batches').select('id,mode,finished_at').in('id', sheets)
    fail('wallet_batches read', e4)
    // a Shopify bulk operation may move a job line hours after the line was made, up to 24 h after the job closed
    for (const s of b ?? []) if (s.mode === 'job') until.set(s.id, s.finished_at ? Date.parse(s.finished_at) + 24 * 3_600_000 : Infinity)
  }
  const pending = waiting.map(k => ({ id: k.id as number, direction: k.direction as Direction, amount: Number(k.amount),
    createdAt: k.created_at as string, sentAt: k.synced_at as string | null, until: until.get(k.batch_id) }))
  const matched = matchPending(pending, unclaimed)
  for (const [id, t] of matched) {
    const { error: e } = await c.from('wallet_lines').update({ status: 'synced', shopify_txn_gid: t.txnGid, balance_after: t.balanceAfter, error: null, synced_at: now }).eq('id', id).eq('status', 'pending')
    fail('wallet_lines link', e)
  }
  const used = new Set([...matched.values()].map(t => t.key))
  const fresh = unclaimed.filter(l => !used.has(l.key)).map(l => ({
    customer_gid: customerGid, direction: l.direction, kind: l.kind, amount: l.amount, balance_after: l.balanceAfter,
    expires_on: l.expiresOn, reason: '', order_ref: l.orderRef, source: 'shopify', idempotency_key: l.key,
    status: 'synced', shopify_txn_gid: l.txnGid, created_at: l.createdAt, synced_at: now,
  }))
  if (fresh.length) {
    const { error: e } = await c.from('wallet_lines').upsert(fresh, { onConflict: 'idempotency_key', ignoreDuplicates: true })
    fail('wallet_lines insert', e)
  }
  const exp = expirySummary(txns)
  const { data: saved, error: e3 } = await c.from('wallet_accounts').update({
    shopify_account_gid: accountGid, balance, expiring_30d: exp.expiring30d, next_expiry_on: exp.nextExpiryOn,
    last_line_at: lines.at(-1)?.createdAt ?? acct.last_line_at, history_loaded_at: acct.history_loaded_at ?? now, synced_at: now,
  }).eq('customer_gid', customerGid).select().single()
  fail('wallet_accounts update', e3)
  return num(saved as AccountRow, 'balance', 'expiring_30d')
}

export interface PostLine extends AdjustInput { customer: ShopCustomer; key: string; actor: string; source: 'lister' | 'bulk'; batchId?: string | null
  /** true = answer as soon as Shopify has moved the credit; the customer-page history line and the account refresh
   *  run after the response (next/server after). account is null in the answer then. */
  defer?: boolean
  /** true (bulk) = write the customer-page history line now but leave the account refresh to the caller, which
   *  refreshes each customer once per chunk instead of once per row. */
  lean?: boolean }

/** Runs work after the response when inside a request (Vercel keeps the function alive for it), else detached. */
export function later(fn: () => Promise<unknown>): void {
  const run = () => fn().catch(e => console.error('[wallet later]', e instanceof Error ? e.message : e))
  try { after(run) } catch { void run() }
}

/** What follows a synced line: the Shopify customer-page history line and the account refresh, side by side. */
async function afterSend(client: ShopifyClient, line: LineRow): Promise<AccountRow | null> {
  const [, account] = await Promise.all([
    line.status === 'synced' ? logToCustomer(client, line).catch(() => {}) : Promise.resolve(),
    syncAccount(client, line.customer_gid).catch(() => null),
  ])
  return account
}

/** The same request key came with a different request. Nothing is sent; the route answers 409. */
export class KeyReused extends Error {}

/** The line already recorded under this key, or null. Throws KeyReused when what is asked now is not what it records. */
export async function recordedLine(key: string, p: AdjustInput & { customerGid: string }): Promise<LineRow | null> {
  const { data, error } = await wdb().from('wallet_lines').select('*').eq('idempotency_key', key).maybeSingle()
  fail('wallet_lines read', error)
  if (!data) return null
  const l = num(data as LineRow, 'amount', 'balance_after')
  const same = l.customer_gid === p.customerGid && l.direction === p.direction && l.kind === p.kind && l.amount === p.amount
    && l.reason === p.reason && (l.order_ref ?? null) === p.orderRef && (l.expires_on ?? null) === (p.direction === 'credit' ? p.expiresOn : null)
  if (!same) throw new KeyReused(`This request was already recorded as ${lineCode(l.id)} (${l.direction === 'credit' ? '+' : '−'}₹${l.amount.toLocaleString('en-IN')}) with different details. Nothing new was sent.`)
  return l
}

/** Records and sends one add/deduct. Same key and same request twice returns the first line untouched. */
export async function postLine(client: ShopifyClient, p: PostLine): Promise<{ line: LineRow; repeated: boolean; account: AccountRow | null }> {
  const c = wdb()
  const asked = { ...p, customerGid: p.customer.id }
  const had = await recordedLine(p.key, asked)
  if (had) return { line: had, repeated: true, account: null }
  const acct = await ensureAccount(p.customer)
  const { data: ins, error } = await c.from('wallet_lines').insert({
    customer_gid: p.customer.id, direction: p.direction, kind: p.kind, amount: p.amount, expires_on: p.direction === 'credit' ? p.expiresOn : null,
    reason: p.reason, order_ref: p.orderRef, team_note: p.teamNote, source: p.source, batch_id: p.batchId ?? null, actor: p.actor,
    idempotency_key: p.key, status: 'pending',
  }).select().single()
  if (error?.code === '23505') { // a parallel request won the key
    return { line: (await recordedLine(p.key, asked))!, repeated: true, account: null }
  }
  fail('wallet_lines insert', error)
  const line = await send(client, ins as LineRow, acct.shopify_account_gid)
  if (p.lean) { if (line.status === 'synced') await logToCustomer(client, line).catch(() => {}); return { line, repeated: false, account: null } }
  if (p.defer) { later(() => afterSend(client, line)); return { line, repeated: false, account: null } }
  return { line, repeated: false, account: await afterSend(client, line) }
}

async function send(client: ShopifyClient, line: LineRow, accountGid: string | null): Promise<LineRow> {
  const c = wdb()
  let patch: Partial<LineRow>
  try {
    const r = await moveCredit(client, { direction: line.direction, amount: Number(line.amount), expiresOn: line.expires_on, customerGid: line.customer_gid, accountGid })
    patch = r.ok
      ? { status: 'synced', shopify_txn_gid: r.txnGid, balance_after: r.balanceAfter, error: null, synced_at: new Date().toISOString() }
      : { status: 'failed', error: r.error.slice(0, 500), shopify_txn_gid: null, balance_after: null } // drops a transaction a sync guessed for it
  } catch (e) {
    // no answer from Shopify: it may have gone through; stays pending until syncAccount finds out
    // (no status here: a parallel sync may already have linked it, and that must stand)
    patch = { error: `No answer from Shopify: ${(e instanceof Error ? e.message : String(e)).slice(0, 300)}` }
  }
  const save = () => c.from('wallet_lines').update(patch).eq('id', line.id).select().single()
  let { data, error } = await save()
  if (error?.code === '23505' && patch.shopify_txn_gid) {
    // Shopify just said this transaction is ours: a line that guessed it (matchPending) goes back to waiting
    await c.from('wallet_lines').update({ status: 'pending', shopify_txn_gid: null, balance_after: null }).eq('shopify_txn_gid', patch.shopify_txn_gid).neq('source', 'shopify').neq('id', line.id)
    ;({ data, error } = await save())
  }
  if (error) {
    // Shopify may have moved the money: never report that as a failure. The line stays pending; syncAccount links it.
    console.error('[wallet] line not saved after sending', line.id, error.message)
    return num({ ...line, status: 'pending' }, 'amount', 'balance_after')
  }
  return num(data as LineRow, 'amount', 'balance_after')
}

/** Puts the line on the Shopify customer page (customer metafield lister.store_credit_log, newest first). */
export async function logToCustomer(client: ShopifyClient, line: LineRow): Promise<void> {
  const r = await client.graphql<{ customer: { metafield: { value: string } | null } | null }>(
    `query($id: ID!) { customer(id: $id) { metafield(namespace: "${HISTORY_NS}", key: "${HISTORY_KEY}") { value } } }`, { id: line.customer_gid })
  if (!r.customer) return
  const value = mergeHistory(r.customer.metafield?.value, historyLine(line))
  const w = await client.graphql<{ metafieldsSet: { userErrors: UserError[] } }>(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { field message code } } }`,
    { m: [{ ownerId: line.customer_gid, namespace: HISTORY_NS, key: HISTORY_KEY, type: 'multi_line_text_field', value }] })
  if (w.metafieldsSet.userErrors.length) throw new Error(w.metafieldsSet.userErrors.map(e => e.message).join('; '))
}

// ── Finding new holders (credit added in Shopify admin, GoKwik, flows) ─────────────────────────────

const HOLDERS_QUERY = `{ customers { edges { node { id storeCreditAccounts { edges { node { id } } } } } } }`

/** Nightly, step 1: reads the finished holders bulk query (started the night before) and returns the customers
 *  that have a Shopify store credit account but no wallet row yet. Step 2: starts the next bulk query.
 *  Read-only on Shopify. The holders file is streamed (about 1.6M customer lines), only account lines are kept. */
export async function discoverHolders(client: ShopifyClient, opts: { start: boolean }): Promise<{ status: string; found: string[]; started: boolean }> {
  const r = await client.graphql<{ currentBulkOperation: { id: string; status: string; url: string | null; query: string; createdAt: string } | null }>(
    `{ currentBulkOperation(type: QUERY) { id status url query createdAt } }`)
  const op = r.currentBulkOperation
  const ours = !!op && op.query.replace(/\s+/g, '') === HOLDERS_QUERY.replace(/\s+/g, '')
  const running = !!op && ['CREATED', 'RUNNING', 'CANCELING'].includes(op.status)
  let found: string[] = []
  if (ours && op!.status === 'COMPLETED' && op!.url && Date.now() - Date.parse(op!.createdAt) < 3 * 864e5) {
    const holders = await readHolderFile(op!.url)
    if (holders.size) {
      const { data, error } = await wdb().from('wallet_accounts').select('customer_gid').in('customer_gid', [...holders])
      fail('wallet_accounts read', error)
      const known = new Set((data ?? []).map(d => d.customer_gid as string))
      found = [...holders].filter(g => !known.has(g))
    }
  }
  let started = false
  if (opts.start && !running) {
    const s = await client.graphql<{ bulkOperationRunQuery: { userErrors: UserError[] } }>(
      `mutation($q: String!) { bulkOperationRunQuery(query: $q) { bulkOperation { id } userErrors { field message code } } }`, { q: HOLDERS_QUERY })
    started = !s.bulkOperationRunQuery.userErrors.length
  }
  return { status: op ? `${ours ? 'holders' : 'other'} ${op.status}` : 'none', found, started }
}

/** Customer gids that own a store credit account, streamed from a holders bulk-query file. */
export async function readHolderFile(url: string): Promise<Set<string>> {
  const holders = new Set<string>()
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`Holders file: HTTP ${res.status}`)
  const reader = res.body.getReader(), dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    buf += done ? dec.decode() : dec.decode(value, { stream: true })
    const parts = buf.split('\n'); buf = done ? '' : parts.pop() ?? ''
    for (const ln of parts) if (ln.includes('"__parentId"')) { const p = JSON.parse(ln).__parentId; if (typeof p === 'string') holders.add(p) }
    if (done) break
  }
  return holders
}

/** Adds a customer found in Shopify to the wallet and loads their history. */
export async function importHolder(client: ShopifyClient, customerGid: string): Promise<AccountRow | null> {
  const cust = await getCustomer(client, customerGid)
  if (!cust) return null
  await ensureAccount(cust)
  return syncAccount(client, customerGid)
}

/** "Send again" for a pending line: first asks Shopify whether it already went through. Sends only 10 minutes after
 *  the last attempt, and only the caller that wins the claim. */
export async function resendLine(client: ShopifyClient, id: number): Promise<LineRow> {
  const c = wdb()
  const get = async () => {
    const { data, error } = await c.from('wallet_lines').select('*').eq('id', id).single()
    fail('wallet_lines read', error)
    return num(data as LineRow, 'amount', 'balance_after')
  }
  let line = await get()
  if (line.status !== 'pending' || line.source === 'shopify') return line
  // a Shopify bulk job may still carry this line: sending it now could credit the customer twice
  if (line.batch_id && (await heldJobBatches()).includes(line.batch_id)) return line
  const acct = await syncAccount(client, line.customer_gid)
  line = await get()
  // a stopped sheet's line is never sent (a sync may still confirm it)
  if (line.batch_id && (await unsendableBatches([line.batch_id])).has(line.batch_id)) return line
  if (!canSendAgain(line)) return line
  // claim: one compare-and-set on synced_at (the last attempt, while pending), after the sync above has used the old one
  const { data: mine, error } = await c.from('wallet_lines').update({ synced_at: new Date().toISOString() }).eq('id', id).eq('status', 'pending')
    .or(`synced_at.is.null,synced_at.lt.${new Date(Date.now() - SEND_AGAIN_AFTER_MS).toISOString()}`).select('id')
  fail('wallet_lines claim', error)
  if (!mine?.length) return get()
  line = await get()
  if (line.direction === 'debit' && acct && Number(line.amount) > Number(acct.balance)) {
    const { data } = await c.from('wallet_lines').update({ status: 'failed', error: 'Balance is now lower than the deduct' }).eq('id', id).eq('status', 'pending').select().single()
    return data as LineRow
  }
  line = await send(client, line, acct?.shopify_account_gid ?? null)
  await afterSend(client, line)
  return line
}

// ── Reads for the page ────────────────────────────────────────────────────────────────────────────

export async function overview() {
  const c = wdb()
  // "Not in Shopify yet" and "Needs a retry" mean pending only: a refused line moved no money and has nothing to retry
  // (the SQL figure counts refused lines too, which left 52 old test lines on the overview for good).
  const [{ data: sql, error }, { data: recent }, { data: top }, { data: waiting }, { count: pending }] = await Promise.all([
    c.rpc('wallet_overview'),
    c.from('wallet_lines').select('*').order('created_at', { ascending: false }).limit(5),
    c.from('wallet_accounts').select('customer_gid,display_name,balance').gt('balance', 0).order('balance', { ascending: false }).limit(4),
    c.from('wallet_lines').select('*').eq('status', 'pending').order('created_at', { ascending: false }).limit(1),
    c.from('wallet_lines').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ])
  fail('wallet_overview', error)
  const figures = { ...(sql as Record<string, unknown>), not_synced: pending ?? 0 }
  return {
    figures, recent: await withNames(recent ?? []), waiting: (await withNames(waiting ?? []))[0] ?? null,
    top: (top ?? []).map(a => ({ customer_gid: a.customer_gid, display_name: a.display_name, balance: Number(a.balance) })),
  }
}

/** Wallet rows for Shopify search hits, so a search shows expiry and last change too. */
export async function accountsFor(gids: string[]) {
  if (!gids.length) return new Map<string, AccountRow>()
  const { data, error } = await wdb().from('wallet_accounts').select('*').in('customer_gid', gids)
  fail('wallet_accounts for', error)
  return new Map((data ?? []).map(r => [r.customer_gid as string, num(r as AccountRow, 'balance', 'expiring_30d')]))
}

export async function listAccounts(opts: { q?: string; filter?: 'all' | 'expiring'; page?: number }) {
  const size = 50, page = Math.max(0, opts.page ?? 0)
  let q = wdb().from('wallet_accounts').select('*', { count: 'exact' })
  if (opts.filter === 'expiring') q = q.gt('expiring_30d', 0).order('next_expiry_on')
  else q = q.order('balance', { ascending: false })
  if (opts.q?.trim()) q = q.ilike('display_name', `%${opts.q.trim().replace(/[%_]/g, '')}%`)
  const { data, count, error } = await q.range(page * size, page * size + size - 1)
  fail('wallet_accounts list', error)
  return { rows: (data ?? []).map(r => num(r as AccountRow, 'balance', 'expiring_30d')), total: count ?? 0, page, size }
}

export async function listLines(opts: { customer?: string; direction?: Direction; source?: string; status?: string; batch?: string; page?: number; q?: string; days?: number }) {
  const size = 50, page = Math.max(0, opts.page ?? 0)
  let q = wdb().from('wallet_lines').select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false })
  if (opts.days) q = q.gte('created_at', new Date(Date.now() - opts.days * 86_400_000).toISOString())
  const term = opts.q?.trim().replace(/[%_,()*"\\:]/g, '').slice(0, 60)
  if (term) {
    // Customer name (wallet rows), order number, reason or sheet code.
    const { data: who } = await wdb().from('wallet_accounts').select('customer_gid').ilike('display_name', `%${term}%`).limit(200)
    const { data: sheet } = await wdb().from('wallet_batches').select('id').ilike('code', `%${term}%`).limit(20)
    const ors = [`reason.ilike.%${term}%`, `order_ref.ilike.%${term.replace(/^#/, '')}%`]
    if (who?.length) ors.push(`customer_gid.in.(${who.map(w => `"${w.customer_gid}"`).join(',')})`)
    if (sheet?.length) ors.push(`batch_id.in.(${sheet.map(b => b.id).join(',')})`)
    q = q.or(ors.join(','))
  }
  if (opts.customer) q = q.eq('customer_gid', opts.customer)
  if (opts.direction) q = q.eq('direction', opts.direction)
  if (opts.source) q = q.eq('source', opts.source)
  if (opts.status) q = q.eq('status', opts.status)
  if (opts.batch) q = q.eq('batch_id', opts.batch)
  const { data, count, error } = await q.range(page * size, page * size + size - 1)
  fail('wallet_lines list', error)
  return { rows: await withNames(data ?? []), total: count ?? 0, page, size }
}

export async function getAccount(customerGid: string) {
  const { data, error } = await wdb().from('wallet_accounts').select('*').eq('customer_gid', customerGid).maybeSingle()
  fail('wallet_accounts read', error)
  return data ? num(data as AccountRow, 'balance', 'expiring_30d') : null
}

export async function getLine(id: number) {
  const { data, error } = await wdb().from('wallet_lines').select('*').eq('id', id).maybeSingle()
  fail('wallet_lines read', error)
  if (!data) return null
  return (await withNames([data]))[0]
}

/** Lines with the customer's short name and the balance before (after ∓ amount). */
async function withNames(rows: Record<string, unknown>[]) {
  const ids = [...new Set(rows.map(r => String(r.customer_gid)))]
  const names = new Map<string, string>(), contacts = new Map<string, string>()
  if (ids.length) {
    const { data } = await wdb().from('wallet_accounts').select('customer_gid,display_name,contact_hint').in('customer_gid', ids)
    for (const a of data ?? []) { names.set(a.customer_gid, a.display_name); contacts.set(a.customer_gid, a.contact_hint ?? '') }
  }
  const blocked = await unsendableBatches(rows.filter(r => r.status === 'pending').map(r => r.batch_id as string | null))
  return rows.map(r => {
    const l = num(r as unknown as LineRow, 'amount', 'balance_after')
    const before = l.balance_after == null ? null : money(l.balance_after - (l.direction === 'credit' ? l.amount : -l.amount))
    return { ...l, customer_name: names.get(l.customer_gid) ?? 'Customer', customer_contact: contacts.get(l.customer_gid) ?? '', balance_before: before, held: blocked.has(l.batch_id ?? '') }
  })
}

/** Accounts the nightly refreshes: oldest sync first. */
export async function staleAccounts(limit: number, olderThanHours = 20): Promise<string[]> {
  const cutoff = new Date(Date.now() - olderThanHours * 3_600_000).toISOString()
  const { data, error } = await wdb().from('wallet_accounts').select('customer_gid')
    .or(`synced_at.is.null,synced_at.lt.${cutoff}`).order('synced_at', { ascending: true, nullsFirst: true }).limit(limit)
  fail('wallet_accounts stale', error)
  return (data ?? []).map(r => r.customer_gid)
}

/** Lister lines still pending after 10 minutes (the write's answer never came back). */
export async function stalePending(limit = 50): Promise<number[]> {
  const cutoff = new Date(Date.now() - SEND_AGAIN_AFTER_MS).toISOString()
  // filtered here, not in the query: a stopped sheet's lines stay pending and must not fill the limit
  const { data, error } = await wdb().from('wallet_lines').select('id,batch_id').eq('status', 'pending').neq('source', 'shopify').lt('created_at', cutoff).limit(1000)
  fail('wallet_lines pending', error)
  const blocked = await unsendableBatches((data ?? []).map(r => r.batch_id as string | null))
  return (data ?? []).filter(r => !blocked.has(r.batch_id as string)).slice(0, limit).map(r => r.id as number)
}

/** Of these sheets, the ones whose pending lines must not be sent: held bulk jobs and stopped sheets. */
export async function unsendableBatches(ids: (string | null)[]): Promise<Set<string>> {
  const wanted = [...new Set(ids.filter((x): x is string => !!x))]
  if (!wanted.length) return new Set()
  const { data, error } = await wdb().from('wallet_batches').select('id').eq('status', 'cancelled').in('id', wanted)
  fail('wallet_batches read', error)
  return new Set([...(await heldJobBatches()), ...(data ?? []).map(b => b.id as string)])
}

/** Bulk-job sheets whose pending lines must not be sent again yet: the job has not finished its credit/debit steps,
 *  or it stopped there less than 24 h ago (a Shopify bulk operation may run up to 24 h after it was started). */
export async function heldJobBatches(): Promise<string[]> {
  const { data, error } = await wdb().from('wallet_batches').select('id,status,job_stage,finished_at').eq('mode', 'job').in('job_stage', ['resolve', 'lines', 'credit', 'debit'])
  fail('wallet_batches read', error)
  return (data ?? []).filter(b => jobHolds(b as { status: string; finished_at: string | null })).map(b => b.id as string)
}

/** Plain words for the one-sheet-at-a-time lock: names the sheet holding it and why it is stuck. */
export async function busyMessage(): Promise<string> {
  const { data } = await wdb().from('wallet_batches').select('code,job_note').eq('status', 'running').limit(1).maybeSingle()
  if (!data) return 'Another sheet is running; wait for it to finish'
  const stuck = typeof data.job_note === 'string' && /^(Waiting|Could not)/.test(data.job_note) ? ` (${data.job_note.replace(/[.;].*$/, '')})` : ''
  return `${data.code} is still running${stuck}. Stop it from Run history, or wait for it to finish`
}

export { wdb as walletDb }
