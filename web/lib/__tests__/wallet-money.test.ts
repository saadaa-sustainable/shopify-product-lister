/** Money safety of the Wallet: in-memory Lister DB + fake Shopify, no network. */
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const db: Record<string, Row[]> = { wallet_accounts: [], wallet_lines: [], wallet_batches: [], wallet_batch_rows: [] }
let seq = 0
const broken = { lineUpdate: false }
/** runs once, just before the next update of the table is applied */
const beforeUpdate: Record<string, undefined | (() => void)> = {}
const rpcs: Record<string, undefined | ((a: any) => unknown)> = {} // eslint-disable-line @typescript-eslint/no-explicit-any

/** PostgREST or(): "a.is.null,a.lt.X,b.not.in.(x,y),c.eq.v" */
function orFilter(expr: string) {
  const parts = expr.split(/,(?![^(]*\))/).map(p => {
    const [col, op, ...rest] = p.split('.')
    const v = rest.join('.')
    if (op === 'is') return (r: Row) => r[col] == null
    if (op === 'lt') return (r: Row) => r[col] != null && r[col] < v
    if (op === 'eq') return (r: Row) => String(r[col]) === v
    if (op === 'not') return (r: Row) => !v.slice(4, -1).split(',').includes(String(r[col]))
    throw new Error(`or(): ${p}`)
  })
  return (r: Row) => parts.some(f => f(r))
}

function q(table: string) {
  const f: ((r: Row) => boolean)[] = []
  let op = 'select', payload: any, one = false, from = 0, to = 1e9, head = false, opts: any // eslint-disable-line @typescript-eslint/no-explicit-any
  const api: any = { // eslint-disable-line @typescript-eslint/no-explicit-any
    select: (_c?: string, o?: Row) => { head = !!o?.head; return api },
    insert: (p: Row) => { op = 'insert'; payload = p; return api },
    update: (p: Row) => { op = 'update'; payload = p; return api },
    upsert: (p: Row, o: Row) => { op = 'upsert'; payload = p; opts = o; return api },
    eq: (k: string, v: unknown) => { f.push(r => r[k] === v); return api },
    neq: (k: string, v: unknown) => { f.push(r => r[k] !== v); return api },
    is: (k: string) => { f.push(r => r[k] == null); return api },
    not: (k: string) => { f.push(r => r[k] != null); return api },
    in: (k: string, v: unknown[]) => { f.push(r => v.includes(r[k])); return api },
    lt: (k: string, v: string) => { f.push(r => r[k] < v); return api },
    gte: (k: string, v: string) => { f.push(r => r[k] != null && r[k] >= v); return api },
    or: (e: string) => { f.push(orFilter(e)); return api },
    order: () => api,
    range: (a: number, b: number) => { from = a; to = b + 1; return api },
    limit: (n: number) => { to = from + n; return api },
    single: () => { one = true; return api }, maybeSingle: () => { one = true; return api },
    then: (ok: any, no: any) => Promise.resolve().then(run).then(ok, no), // eslint-disable-line @typescript-eslint/no-explicit-any
  }
  function run() {
    const t = db[table]; let out: Row[] = []
    if (op === 'insert') {
      for (const p of [payload].flat()) {
        if (table === 'wallet_lines' && t.some(r => r.idempotency_key === p.idempotency_key)) return { data: null, error: { code: '23505', message: 'dup' } }
        const row = { id: ++seq, created_at: new Date().toISOString(), shopify_txn_gid: null, synced_at: null, ...p }; t.push(row); out.push(row)
      }
    } else if (op === 'upsert') {
      for (const p of [payload].flat()) {
        const cur = t.find(r => r[opts.onConflict] === p[opts.onConflict])
        if (cur) { if (!opts.ignoreDuplicates) Object.assign(cur, p); out.push(cur) }
        else { const row = { id: ++seq, shopify_txn_gid: null, ...p }; t.push(row); out.push(row) }
      }
    } else {
      if (op === 'update') { const h = beforeUpdate[table]; delete beforeUpdate[table]; h?.() }
      out = t.filter(r => f.every(x => x(r)))
      if (op === 'update') {
        if (table === 'wallet_lines' && broken.lineUpdate && ('status' in payload || 'error' in payload)) return { data: null, error: { message: 'db down' } }
        if (table === 'wallet_lines' && payload.shopify_txn_gid && t.some(r => !out.includes(r) && r.shopify_txn_gid === payload.shopify_txn_gid))
          return { data: null, error: { code: '23505', message: 'duplicate shopify_txn_gid' } }
        out.forEach(r => Object.assign(r, payload))
      }
    }
    const copy = out.slice(from, to).map(r => ({ ...r }))
    return { data: head ? null : one ? copy[0] ?? null : copy, count: out.length, error: null }
  }
  return api
}

const shopRef: { client: any } = { client: null } // eslint-disable-line @typescript-eslint/no-explicit-any
jest.mock('@/lib/lister-db', () => ({ listerDbEnabled: () => true, requireListerDb: () => ({ from: q, rpc: async (n: string, a: unknown) => (await rpcs[n]?.(a)) ?? { data: null, error: null } }) }))
jest.mock('next/server', () => ({
  after: (fn: () => unknown) => fn(),
  NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, json: async () => body }) },
}))
jest.mock('@/lib/shopify-client', () => ({ clientFromEnv: () => shopRef.client }))
jest.mock('@/lib/auth', () => ({ getSessionUser: async () => ({ role: 'admin', email: 'a@b.c', name: 'A' }) }))
jest.mock('@/lib/change-log', () => ({ logChange: async () => {} }))

import { listLines, postLine, resendLine, stalePending, syncAccount } from '@/lib/wallet'
import { cancelBatch, getBatch, runBatch } from '@/lib/wallet-bulk'
import { advanceJob, parseResult } from '@/lib/wallet-job'
import { adjustRequest, canSendAgain, checkAdjust, checkSheet, finishedHeadline, matchPending, type AdjustForm, type TxnLine } from '@/lib/wallet-rules'
import { POST as adjustRoute } from '@/app/api/wallet/route'
import { POST as bulkRoute } from '@/app/api/wallet/bulk/route'

const CUST = 'gid://shopify/Customer/1'
/** Fake store: mode 'ok' | 'lost' (applied, answer lost) | 'refuse' | 'slow' */
function shop() {
  const s = { mode: 'ok', txns: [] as Row[], balance: 0, release: null as null | (() => void) }
  const cust = (id = CUST) => ({ id, firstName: 'A', lastName: 'B', displayName: 'A B', email: null, phone: null, numberOfOrders: '0',
    storeCreditAccounts: { nodes: [{ id: 'acct', balance: { amount: String(s.balance), currencyCode: 'INR' } }] } })
  const client: any = { graphql: async (query: string, v: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const m = /storeCreditAccount(Credit|Debit)\(/.exec(query)
    if (m) {
      const credit = m[1] === 'Credit', amt = Number((v.input.creditAmount ?? v.input.debitAmount).amount), mode = s.mode
      if (mode.startsWith('slow')) await new Promise<void>(r => { s.release = r })
      if (mode.endsWith('refuse')) return { [`storeCreditAccount${m[1]}`]: { storeCreditAccountTransaction: null, userErrors: [{ message: 'no' }] } }
      s.balance += credit ? amt : -amt
      const t = { __typename: `StoreCreditAccount${m[1]}Transaction`, id: `t${s.txns.length + 1}`, amount: { amount: String(credit ? amt : -amt) }, balanceAfterTransaction: { amount: String(s.balance) }, createdAt: new Date().toISOString(), event: 'ADJUSTMENT', origin: null }
      s.txns.push(t)
      if (mode.endsWith('lost')) throw new Error('timeout')
      return { [`storeCreditAccount${m[1]}`]: { storeCreditAccountTransaction: { id: t.id, balanceAfterTransaction: t.balanceAfterTransaction, account: { id: 'acct' } }, userErrors: [] } }
    }
    if (query.includes('transactions(')) return { storeCreditAccount: { balance: { amount: String(s.balance) }, transactions: { nodes: [...s.txns], pageInfo: { hasNextPage: false } } } }
    if (query.includes('metafieldsSet')) return { metafieldsSet: { userErrors: [] } }
    if (query.includes('metafield(')) return { customer: { metafield: null } }
    return { customer: cust(v?.id) }
  } }
  shopRef.client = client
  return { s, client, cust }
}
const base = { direction: 'credit' as const, kind: 'goodwill' as const, amount: 500, reason: 'late', orderRef: null, teamNote: null, expiresOn: null, actor: 'x', source: 'lister' as const }
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
const tick = () => new Promise(r => setTimeout(r, 20))
const pendingLine = (over: Row = {}) => ({ id: 900, customer_gid: CUST, direction: 'credit', kind: 'goodwill', amount: 500, status: 'pending', source: 'lister', batch_id: null, expires_on: null, reason: 'late', order_ref: null, created_at: ago(30), synced_at: null, shopify_txn_gid: null, idempotency_key: 'k', ...over })
const account = () => db.wallet_accounts.push({ customer_gid: CUST, shopify_account_gid: 'acct' })
const post = (route: (req: never) => unknown, body: Row) => route({ json: async () => body } as never) as unknown as Promise<{ status: number; json: () => Promise<Row> }>
const sheetRow = (batch_id: string, over: Row = {}) => ({ batch_id, row_no: 2, raw: { phone_or_email: CUST }, customer_gid: CUST, direction: 'credit', kind: 'goodwill', amount: 100, reason: 'abc', order_ref: null, expires_on: null, check_state: 'ready', line_id: null, problem: null, ...over })
beforeEach(() => { for (const k of Object.keys(db)) db[k].length = 0; broken.lineUpdate = false; for (const k of Object.keys(beforeUpdate)) delete beforeUpdate[k]; for (const k of Object.keys(rpcs)) delete rpcs[k] })

describe('C1: matching pending lines', () => {
  it('a failed line never claims the transaction of a later line', async () => {
    const { s, client, cust } = shop()
    s.mode = 'refuse'; await postLine(client, { ...base, customer: cust(), key: 'k-first-fail' })
    s.mode = 'lost'; await postLine(client, { ...base, customer: cust(), key: 'k-second-ok' }); await tick()
    expect(db.wallet_lines.map(l => [l.status, l.shopify_txn_gid])).toEqual([['failed', null], ['synced', 't1']])
  })
  const txn: TxnLine = { key: 't', txnGid: 't', direction: 'credit', kind: 'shopify_credit', manual: true, amount: 5, balanceAfter: 5, createdAt: '2026-12-10T12:00:00Z', expiresOn: null, orderRef: null }
  const p = { id: 1, direction: 'credit' as const, amount: 5 }
  it('only within a few minutes of a send attempt', () => {
    expect(matchPending([{ ...p, createdAt: '2026-12-10T09:00:00Z' }], [txn]).size).toBe(0)
    expect(matchPending([{ ...p, createdAt: '2026-12-10T11:58:00Z' }], [txn]).size).toBe(1)
    expect(matchPending([{ ...p, createdAt: '2026-12-10T09:00:00Z', sentAt: '2026-12-10T11:59:00Z' }], [txn]).size).toBe(1)
  })
  it('a bulk job line may be moved by Shopify hours later, until the job closed', () => {
    expect(matchPending([{ ...p, createdAt: '2026-12-10T09:00:00Z', until: Infinity }], [txn]).size).toBe(1)
    expect(matchPending([{ ...p, createdAt: '2026-12-10T09:00:00Z', until: Date.parse('2026-12-10T10:00:00Z') }], [txn]).size).toBe(0)
  })
  it('syncAccount gives job lines the long window', async () => {
    const { s, client } = shop(); account()
    db.wallet_batches.push({ id: 'J', mode: 'job', finished_at: null })
    db.wallet_lines.push(pendingLine({ batch_id: 'J', source: 'bulk', created_at: ago(120) }))
    s.txns.push({ __typename: 'StoreCreditAccountCreditTransaction', id: 't1', amount: { amount: '500' }, balanceAfterTransaction: { amount: '500' }, createdAt: ago(1), event: 'ADJUSTMENT', origin: null })
    await syncAccount(client, CUST)
    expect(db.wallet_lines[0].status).toBe('synced')
  })
  it('Shopify answering the real line wins over an older pending line that took its transaction', async () => {
    const { client, cust } = shop(); account()
    db.wallet_lines.push(pendingLine({ status: 'synced', shopify_txn_gid: 't1' }))
    const r = await postLine(client, { ...base, customer: cust(), key: 'k-real-line' })
    expect([r.line.status, r.line.shopify_txn_gid]).toEqual(['synced', 't1'])
    expect([db.wallet_lines[0].status, db.wallet_lines[0].shopify_txn_gid]).toEqual(['pending', null])
  })
  it('a bulk result with only a top-level error is unknown, not refused', () => {
    expect(parseResult('credit', JSON.stringify({ errors: [{ message: 'Internal error' }], __lineNumber: 0 }))).toBeNull()
    expect(parseResult('credit', JSON.stringify({ data: { storeCreditAccountCredit: null }, __lineNumber: 0 }))).toBeNull()
    expect(parseResult('credit', JSON.stringify({ data: { storeCreditAccountCredit: { storeCreditAccountTransaction: null, userErrors: [{ message: 'no' }] } }, __lineNumber: 0 }))).toMatchObject({ ok: false, error: 'no' })
  })
  it.each([
    ['credit', ['failed', 'failed']],
    ['debit', ['pending', 'failed']], // the add was already sent to Shopify
    ['history', ['pending', 'pending']],
  ])('Stop in the %s stage closes only lines Shopify never got', async (stage, expected) => {
    db.wallet_batches.push({ id: 'J', status: 'running', mode: 'job', job_stage: stage, job_op: null })
    db.wallet_lines.push(pendingLine({ id: 1, batch_id: 'J' }), pendingLine({ id: 2, batch_id: 'J', direction: 'debit', idempotency_key: 'k2' }))
    await cancelBatch('J')
    expect(db.wallet_lines.map(l => l.status)).toEqual(expected)
  })
})

describe('C2: Send again', () => {
  it('two at once send one', async () => {
    const { s, client } = shop(); account(); db.wallet_lines.push(pendingLine())
    await Promise.all([resendLine(client, 900), resendLine(client, 900)]); await tick()
    expect(s.txns).toHaveLength(1)
  })
  it('never while the first request may still be running', async () => {
    const { s, client, cust } = shop(); s.mode = 'slow'
    const p = postLine(client, { ...base, customer: cust(), key: 'k1-abcdefg' })
    await tick(); const release = s.release!; s.mode = 'ok'
    await resendLine(client, db.wallet_lines[0].id); release(); await p; await tick()
    expect(s.txns).toHaveLength(1)
  })
  it('waits 10 minutes after the last attempt, then sends once; a lost resend is found, not repeated', async () => {
    const { s, client } = shop(); account(); db.wallet_lines.push(pendingLine({ synced_at: ago(2) }))
    await resendLine(client, 900); expect(s.txns).toHaveLength(0)
    db.wallet_lines[0].synced_at = ago(11)
    s.mode = 'lost'; await resendLine(client, 900); await resendLine(client, 900); await tick()
    expect(s.txns).toHaveLength(1)
    expect(db.wallet_lines[0].status).toBe('synced')
  })
  it('the page offers it only when the server would send', () => {
    expect(canSendAgain(pendingLine({ created_at: ago(2) }))).toBe(false)
    expect(canSendAgain(pendingLine())).toBe(true)
    expect(canSendAgain(pendingLine({ synced_at: ago(2) }))).toBe(false)
  })
})

describe('C3 and retries', () => {
  it.each([['amount', { amount: 2000 }], ['reason', { reason: 'other' }], ['type', { kind: 'compensation' as const }], ['direction', { direction: 'debit' as const, kind: 'other' as const }], ['expiry', { expiresOn: '2099-01-01' }], ['order', { orderRef: '#123456' }]])(
    'same key, different %s: refused', async (_n, change) => {
      const { s, client, cust } = shop()
      await postLine(client, { ...base, customer: cust(), key: 'same-key-1' })
      await expect(postLine(client, { ...base, ...change, customer: cust(), key: 'same-key-1' })).rejects.toThrow(/already recorded/)
      expect(s.txns).toHaveLength(1)
    })
  it('the route answers 409 for another customer', async () => {
    const { s } = shop()
    const body = { action: 'adjust', customerId: CUST, key: 'adj:same-key-1', direction: 'credit', kind: 'goodwill', amount: 500, reason: 'late', confirm: true }
    expect((await post(adjustRoute, body)).status).toBe(200)
    const r = await post(adjustRoute, { ...body, customerId: 'gid://shopify/Customer/2' })
    expect(r.status).toBe(409)
    expect((await r.json()).error).toMatch(/already recorded/)
    expect(s.txns).toHaveLength(1)
  })
  it('a retried deduct returns the recorded line, not "more than the balance"', async () => {
    const { s } = shop(); s.balance = 500
    const body = { action: 'adjust', customerId: CUST, key: 'adj:deduct-key', direction: 'debit', kind: 'correction', amount: 500, reason: 'twice', confirm: true }
    await post(adjustRoute, body); await tick()
    const r = await post(adjustRoute, body)
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ repeated: true, line: { status: 'synced' } })
    expect(s.txns).toHaveLength(1)
  })
  const form: AdjustForm = { customerId: 'c1', direction: 'credit', kind: 'goodwill', amount: 500, reason: 'late', orderRef: null, exp: '90', expDate: '' }
  it('the page keeps the key for the same values and makes a new one when any change', () => {
    let n = 0; const make = () => `k${++n}`
    const a = adjustRequest(null, form, '2026-12-28', make)
    expect(adjustRequest(a, { ...form, reason: ' late ' }, '2026-12-28', make)).toBe(a)
    expect(adjustRequest(a, { ...form, customerId: 'c2' }, '2026-12-28', make).key).toBe('k2')
    expect(adjustRequest(a, { ...form, exp: '30' }, '2026-12-28', make).key).toBe('k3')
  })
  it('a retry after midnight keeps the key and sends the same expiry date', () => {
    const a = adjustRequest(null, form, '2026-12-28', () => 'k1')
    expect(a.expiresOn).toBe('2027-03-28')
    expect(adjustRequest(a, form, '2026-12-29', () => 'k2')).toBe(a)
  })
  it('the route returns a recorded line even when its expiry is no longer in the future', async () => {
    const { s } = shop()
    db.wallet_lines.push(pendingLine({ idempotency_key: 'adj:old-request', expires_on: '2020-01-01', status: 'synced' }))
    const r = await post(adjustRoute, { action: 'adjust', customerId: CUST, key: 'adj:old-request', direction: 'credit', kind: 'goodwill', amount: 500, reason: 'late', expiresOn: '2020-01-01', confirm: true })
    expect(r.status).toBe(200)
    expect(s.txns).toHaveLength(0)
  })
})

describe('H2: resumed sheet', () => {
  it('links a row already recorded before looking at the balance', async () => {
    const { client } = shop()
    db.wallet_batches.push({ id: 'B', status: 'running', mode: 'rows' })
    db.wallet_batch_rows.push(sheetRow('B', { direction: 'debit', kind: 'correction', amount: 500 }))
    db.wallet_lines.push(pendingLine({ id: 1000, idempotency_key: 'B:2', batch_id: 'B', direction: 'debit', status: 'synced' }))
    await runBatch(client, 'B', 'x', 500)
    expect(db.wallet_batch_rows[0]).toMatchObject({ line_id: 1000, problem: null })
    expect(db.wallet_batches[0]).toMatchObject({ status: 'done', rows_done: 1, rows_failed: 0 })
  })
  it('a database error after the Shopify write is not a failed row, and not counted done', async () => {
    const { s, client } = shop(); broken.lineUpdate = true
    db.wallet_batches.push({ id: 'B', status: 'running', mode: 'rows' })
    db.wallet_batch_rows.push(sheetRow('B'))
    const orig = client.graphql; client.graphql = (qq: string, v: unknown) => qq.includes('transactions(') ? Promise.reject(new Error('down')) : orig(qq, v)
    await runBatch(client, 'B', 'x', 500)
    expect(db.wallet_batch_rows[0].problem).toBeNull()
    expect(db.wallet_batches[0]).toMatchObject({ rows_done: 0, rows_failed: 0 })
    expect((await getBatch('B'))!.pending).toBe(1)
    expect(s.txns).toHaveLength(1)
  })
})

describe('H3: repeated sheet content', () => {
  const setup = (lineStatus: string) => {
    db.wallet_batches.push({ id: 'OLD', code: 'IMP-1', file_name: 'a.csv', status: 'cancelled', mode: 'job', started_at: ago(60) })
    db.wallet_batches.push({ id: 'NEW', code: 'IMP-2', file_name: 'b.csv', status: 'checked', mode: 'rows', rows_ready: 1 })
    db.wallet_lines.push(pendingLine({ id: 1, batch_id: 'OLD', status: lineStatus, idempotency_key: 'OLD:2' }))
    db.wallet_batch_rows.push(sheetRow('OLD', { raw: { phone_or_email: '9876543210' }, line_id: 1 }))
    db.wallet_batch_rows.push(sheetRow('NEW', { raw: { phone_or_email: '+91 98765 43210' }, customer_gid: null }))
  }
  it('warns for a renamed copy of a stopped sheet and the server wants an extra confirmation', async () => {
    const { s } = shop(); setup('synced')
    expect((await getBatch('NEW'))!.repeat).toMatchObject({ code: 'IMP-1', rows: 1 })
    const r = await post(bulkRoute, { action: 'run', id: 'NEW', confirm: true })
    expect(r.status).toBe(409)
    expect(db.wallet_batches[1].status).toBe('checked')
    expect(s.txns).toHaveLength(0)
  })
  it('a row that never moved is not a repeat', async () => {
    shop(); setup('failed')
    expect((await getBatch('NEW'))!.repeat).toBeNull()
  })
})

describe('H4: amounts and cells', () => {
  const amount = (a: unknown) => { const r = checkAdjust({ direction: 'credit', kind: 'goodwill', amount: a, reason: 'abc' }, null); return 'value' in r ? r.value.amount : 'no' }
  it.each([['500', 500], ['500.50', 500.5], ['1,000', 1000], ['10,000', 10000], ['₹ 500', 500], [500.5, 500.5]])('accepts %s', (a, v) => expect(amount(a)).toBe(v))
  it('reads lakh grouping (then applies the per line limit)', () =>
    expect(checkAdjust({ direction: 'credit', kind: 'goodwill', amount: '1,00,000', reason: 'abc' }, null)).toEqual({ error: expect.stringContaining('at most') }))
  it.each(['12,50', '1e4', '100.005', 100.005, 'Rs.500', '1,00', '-100', ''])('rejects %s', a => expect(amount(a)).toBe('no'))
  it('a row with more cells than the header is a row to fix', () => {
    const r = checkSheet('phone_or_email,amount,reason\n9876543210,1,000,Late', '2026-12-28')
    expect('rows' in r && r.rows[0].check).toBe('to_fix')
  })
  it('rejects impossible dates', () => {
    for (const d of ['2027-02-31', '2027-13-01', '2027-04-31'])
      expect(checkAdjust({ direction: 'credit', kind: 'goodwill', amount: 1, reason: 'abc', expiresOn: d }, null, '2026-12-28')).toEqual({ error: expect.any(String) })
  })
})

describe('H5: one sheet, one way', () => {
  it('runBatch never runs a job sheet row by row', async () => {
    const { s, client } = shop()
    db.wallet_batches.push({ id: 'J', status: 'running', mode: 'job', job_stage: 'resolve' }); db.wallet_batch_rows.push(sheetRow('J'))
    await runBatch(client, 'J', 'x', 500)
    expect(s.txns).toHaveLength(0)
    expect(db.wallet_batches[0].status).toBe('running')
  })
  it('a tab that lost the start does not run the rows', async () => {
    const { s, client } = shop()
    db.wallet_batches.push({ id: 'J', status: 'checked', mode: 'rows' }); db.wallet_batch_rows.push(sheetRow('J'))
    beforeUpdate.wallet_batches = () => Object.assign(db.wallet_batches[0], { status: 'running', mode: 'job', job_stage: 'resolve' }) // the other tab's startJob
    await runBatch(client, 'J', 'x', 500)
    expect(db.wallet_batches[0].mode).toBe('job')
    expect(s.txns).toHaveLength(0)
  })
})

describe('H6: what really moved', () => {
  it('sums synced lines only', async () => {
    shop()
    db.wallet_batches.push({ id: 'B', status: 'done', mode: 'rows', rows_done: 3, amount_total: 1500 })
    db.wallet_lines.push(pendingLine({ id: 1, batch_id: 'B', status: 'synced', idempotency_key: 'a' }), pendingLine({ id: 2, batch_id: 'B', idempotency_key: 'b' }), pendingLine({ id: 3, batch_id: 'B', status: 'failed', idempotency_key: 'c' }))
    const r = (await getBatch('B'))!
    expect(r).toMatchObject({ pending: 1, moved: { added: 500, deducted: 0, wallets: 1 } })
    expect(r.batch.rows_done).toBe(1)
  })
})

describe('review 1: a parallel sync linked the line while it was being sent', () => {
  const run = async (mode: string) => {
    const { s, client, cust } = shop(); s.mode = mode
    const p = postLine(client, { ...base, customer: cust(), key: 'k-parallel' })
    await tick()
    Object.assign(db.wallet_lines[0], { status: 'synced', shopify_txn_gid: 'tX', balance_after: 500 }) // the sync
    s.release!(); await p; await tick()
    return db.wallet_lines[0]
  }
  it('a lost answer does not turn it back to pending', async () => expect(await run('slowlost')).toMatchObject({ status: 'synced', shopify_txn_gid: 'tX' }))
  it('a refusal also drops the guessed transaction', async () => expect(await run('slowrefuse')).toMatchObject({ status: 'failed', shopify_txn_gid: null, balance_after: null }))
  it('the sync links only a line that is still pending', async () => {
    const { s, client } = shop(); account(); db.wallet_lines.push(pendingLine({ created_at: ago(1) }))
    s.txns.push({ __typename: 'StoreCreditAccountCreditTransaction', id: 't1', amount: { amount: '500' }, balanceAfterTransaction: { amount: '500' }, createdAt: ago(0), event: 'ADJUSTMENT', origin: null })
    beforeUpdate.wallet_lines = () => { db.wallet_lines[0].status = 'failed' } // Shopify's refusal arrived in between
    await syncAccount(client, CUST)
    expect(db.wallet_lines[0]).toMatchObject({ status: 'failed', shopify_txn_gid: null })
  })
})

describe('review 3: a waiting job line and a single add', () => {
  it('the single add keeps its own transaction', () => {
    const txn: TxnLine = { key: 't', txnGid: 't', direction: 'credit', kind: 'shopify_credit', manual: true, amount: 5, balanceAfter: 5, createdAt: '2026-12-10T12:00:00Z', expiresOn: null, orderRef: null }
    const m = matchPending([
      { id: 1, direction: 'credit', amount: 5, createdAt: '2026-12-10T09:00:00Z', until: Infinity },
      { id: 2, direction: 'credit', amount: 5, createdAt: '2026-12-10T11:59:00Z' },
    ], [txn])
    expect([...m.keys()]).toEqual([2])
  })
})

describe('review 4: stopped sheets', () => {
  it('Stop while the ledger lines are being made closes them', async () => {
    const { client } = shop()
    db.wallet_batches.push({ id: 'J', status: 'running', mode: 'job', job_stage: 'lines', job_op: null, created_by: 'x' })
    rpcs.wallet_job_make_lines = async () => {
      await cancelBatch('J')
      db.wallet_lines.push(pendingLine({ batch_id: 'J', source: 'bulk' }))
      return { data: 1, error: null }
    }
    await advanceJob(client, 'J', 500)
    expect(db.wallet_lines[0].status).toBe('failed')
  })
  it.each(['rows', 'job'])('the nightly retry never sends a line of a cancelled %s sheet', async mode => {
    const { s, client } = shop(); account()
    db.wallet_batches.push({ id: 'B', status: 'cancelled', mode, job_stage: mode === 'job' ? 'history' : null, finished_at: ago(3000) })
    db.wallet_lines.push(pendingLine({ batch_id: 'B', source: 'bulk', created_at: ago(3000) }))
    expect(await stalePending()).toEqual([])
    await resendLine(client, 900); await tick()
    expect(s.txns).toHaveLength(0)
  })
  it('Stop takes effect between chunks', async () => {
    const { s, client } = shop()
    db.wallet_batches.push({ id: 'B', status: 'running', mode: 'rows' })
    for (let i = 0; i < 15; i++) db.wallet_batch_rows.push(sheetRow('B', { row_no: i + 2 }))
    beforeUpdate.wallet_batch_rows = () => { db.wallet_batches[0].status = 'cancelled' }
    await runBatch(client, 'B', 'x', 5000)
    expect(s.txns.length).toBeLessThanOrEqual(10)
    expect(db.wallet_batches[0].status).toBe('cancelled')
  })
  it('done never overwrites cancelled', async () => {
    const { client } = shop()
    db.wallet_batches.push({ id: 'B', status: 'running', mode: 'rows' })
    beforeUpdate.wallet_batches = () => { db.wallet_batches[0].status = 'cancelled' }
    await runBatch(client, 'B', 'x', 500)
    expect(db.wallet_batches[0].status).toBe('cancelled')
  })
})

describe('review 5: rows recorded but not yet linked', () => {
  it('still count as already run', async () => {
    shop()
    db.wallet_batches.push({ id: 'OLD', code: 'IMP-1', status: 'cancelled', mode: 'rows', started_at: ago(60) }, { id: 'NEW', code: 'IMP-2', status: 'checked', mode: 'rows' })
    db.wallet_lines.push(pendingLine({ id: 1, batch_id: 'OLD', status: 'synced', idempotency_key: 'OLD:2' }))
    db.wallet_batch_rows.push(sheetRow('OLD'), sheetRow('NEW'))
    expect((await getBatch('NEW'))!.repeat).toMatchObject({ code: 'IMP-1', rows: 1 })
  })
})

describe('review 6: a single line holds a job transaction', () => {
  it('is released, so the job does not wedge', async () => {
    const { client } = shop()
    const orig = client.graphql
    client.graphql = async (qq: string, v: unknown) => qq.includes('BulkOperation') ? { node: { id: 'op', status: 'COMPLETED', url: 'https://x/result', partialDataUrl: null, objectCount: '1', rootObjectCount: '1', errorCode: null } } : orig(qq, v)
    const realFetch = global.fetch
    global.fetch = (async () => new Response(JSON.stringify({ data: { storeCreditAccountCredit: { storeCreditAccountTransaction: { id: 't9', balanceAfterTransaction: { amount: '500' }, account: { id: 'acct' } }, userErrors: [] } }, __lineNumber: 0 }))) as typeof fetch
    db.wallet_batches.push({ id: 'J', status: 'running', mode: 'job', job_stage: 'credit', job_op: 'op' })
    db.wallet_lines.push(pendingLine({ id: 1, status: 'synced', shopify_txn_gid: 't9' }), pendingLine({ id: 2, batch_id: 'J', source: 'bulk', idempotency_key: 'J:2' }))
    rpcs.wallet_job_apply = () => {
      if (db.wallet_lines.some(l => l.id !== 2 && l.shopify_txn_gid === 't9')) return { data: null, error: { code: '23505', message: 'duplicate key wallet_lines_shopify_txn_gid_key' } }
      Object.assign(db.wallet_lines[1], { status: 'synced', shopify_txn_gid: 't9' })
      return { data: 1, error: null }
    }
    try { await advanceJob(client, 'J', 0) } finally { global.fetch = realFetch }
    expect(db.wallet_batches[0].job_stage).toBe('debit')
    expect(db.wallet_lines.map(l => [l.status, l.shopify_txn_gid])).toEqual([['pending', null], ['synced', 't9']])
  })
})

describe('review: screen truths', () => {
  it('a sheet where nothing synced does not read "₹0 is in 0 wallets"', () => {
    const none = { added: 0, deducted: 0, wallets: 0 }
    expect(finishedHeadline(none, 0)).toBe('No money moved')
    expect(finishedHeadline(none, 2)).toBe('Nothing confirmed yet')
    expect(finishedHeadline({ added: 500, deducted: 0, wallets: 1 }, 0)).toBe('₹500 is in 1 wallet')
    expect(finishedHeadline({ added: 0, deducted: 99.5, wallets: 2 }, 0)).toBe('₹99.50 taken from 2 wallets')
  })
  it('"Send again" is not offered on a held job line', async () => {
    db.wallet_batches.push({ id: 'J', status: 'running', mode: 'job', job_stage: 'credit' })
    db.wallet_lines.push(pendingLine({ batch_id: 'J', source: 'bulk' }))
    const { rows } = await listLines({})
    expect(canSendAgain(rows[0])).toBe(false)
  })
})
