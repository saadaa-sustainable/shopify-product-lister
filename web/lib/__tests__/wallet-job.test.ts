jest.mock('@/lib/wallet', () => ({ walletDb: () => { throw new Error('no db in tests') } }))
import { addDirect, customerCollector, directIds, historyValues, mutationLine, parseResult, resolveRows, startError, wantedKeys, type SheetRow } from '@/lib/wallet-job'

const row = (row_no: number, who: string, direction: 'credit' | 'debit', amount: number): SheetRow =>
  ({ row_no, raw: { phone_or_email: who }, customer_gid: null, direction, amount })

describe('wallet bulk job', () => {
  const rows = [
    row(2, '9166993949', 'credit', 100),
    row(3, 'Anita@Example.com', 'debit', 30),
    row(4, '9000000000', 'credit', 50),
    row(5, '+91 91669 93949', 'debit', 150),
    row(6, 'anita@example.com', 'debit', 40),
  ]

  function collect() {
    const col = customerCollector(wantedKeys(rows))
    for (const o of [
      { id: 'gid://shopify/Customer/1', email: 'dev@x.in', phone: '+919166993949', firstName: 'Devesh', lastName: 'Bhargava', displayName: 'Devesh B', metafield: { value: 'old line · WL-1' } },
      { id: 'gid://shopify/StoreCreditAccount/11', balance: { amount: '60.00', currencyCode: 'INR' }, __parentId: 'gid://shopify/Customer/1' },
      { id: 'gid://shopify/Customer/2', email: 'anita@example.com', phone: null, firstName: 'Anita', lastName: 'Sharma', displayName: '', metafield: null },
      { id: 'gid://shopify/StoreCreditAccount/22', balance: { amount: '50.00', currencyCode: 'INR' }, __parentId: 'gid://shopify/Customer/2' },
      { id: 'gid://shopify/Customer/3', email: 'other@x.in', phone: '+918888888888', firstName: 'Not', lastName: 'Wanted', displayName: '', metafield: null },
    ]) col.add(o)
    return col
  }

  it('keeps only customers the sheet names, with their INR balance and history', () => {
    const { byId } = collect()
    expect([...byId.keys()]).toEqual(['gid://shopify/Customer/1', 'gid://shopify/Customer/2'])
    expect(byId.get('gid://shopify/Customer/1')).toMatchObject({ balance: 60, accountId: 'gid://shopify/StoreCreditAccount/11', name: 'Devesh B', log: 'old line · WL-1' })
  })

  it('resolves rows, checks deducts against balance plus the sheet adds, history rides on the first row', () => {
    const r = resolveRows(rows, collect().byId)
    expect(r.map(x => [x.row_no, x.customer_gid?.split('/').pop() ?? null, x.problem])).toEqual([
      [2, '1', null],
      [3, '2', null],                                     // 50 - 30 = 20 left
      [4, null, 'No customer with this phone or email'],
      [5, '1', null],                                     // 60 + 100 = 160 ≥ 150
      [6, '2', 'Deduct is more than the balance (₹20)'],  // only 20 left after row 3
    ])
    expect(r.find(x => x.row_no === 2)!.prior_log).toBe('old line · WL-1')
    expect(r.find(x => x.row_no === 5)!.prior_log).toBeNull()
  })

  it('writes credit and debit variables by customer id, credits never notify', () => {
    expect(JSON.parse(mutationLine('credit', { customer_gid: 'gid://shopify/Customer/1', amount: 100, expires_on: '2027-03-14' }))).toEqual({
      id: 'gid://shopify/Customer/1', input: { creditAmount: { amount: '100.00', currencyCode: 'INR' }, notify: false, expiresAt: '2027-03-14T18:29:59.000Z' },
    })
    expect(JSON.parse(mutationLine('debit', { customer_gid: 'gid://shopify/Customer/1', amount: 5, expires_on: null }))).toEqual({
      id: 'gid://shopify/Customer/1', input: { debitAmount: { amount: '5.00', currencyCode: 'INR' } },
    })
  })

  it('reads bulk mutation results by line number', () => {
    const ok = JSON.stringify({ data: { storeCreditAccountCredit: { storeCreditAccountTransaction: { id: 'T1', balanceAfterTransaction: { amount: '160.0' }, account: { id: 'A1' } }, userErrors: [] } }, __lineNumber: 0 })
    const bad = JSON.stringify({ data: { storeCreditAccountDebit: { storeCreditAccountTransaction: null, userErrors: [{ message: 'Insufficient funds' }] } }, __lineNumber: 3 })
    expect(parseResult('credit', ok)).toEqual({ seq: 0, ok: true, txn: 'T1', after: 160, account: 'A1', error: null })
    expect(parseResult('debit', bad)).toEqual({ seq: 3, ok: false, txn: null, after: null, account: null, error: 'Insufficient funds' })
    expect(parseResult('credit', '')).toBeNull()
  })

  it('puts this sheet’s lines on top of each customer’s history, oldest first in', () => {
    const base = { kind: 'goodwill', reason: 'Diwali', actor: 'a@saadaa.in', created_at: '2026-12-15T06:00:00Z', synced_at: '2026-12-15T06:00:00Z' }
    const v = historyValues(new Map([['C1', 'old · WL-1']]), [
      { ...base, id: 9, customer_gid: 'C1', direction: 'debit', amount: 5, balance_after: 155 },
      { ...base, id: 8, customer_gid: 'C1', direction: 'credit', amount: 100, balance_after: 160 },
      { ...base, id: 10, customer_gid: 'C2', direction: 'credit', amount: 20, balance_after: 20 },
    ])
    const c1 = v.get('C1')!.split('\n')
    expect(c1).toHaveLength(3)
    expect(c1[0]).toContain('WL-9')
    expect(c1[1]).toContain('WL-8')
    expect(c1[2]).toBe('old · WL-1')
    expect(v.get('C2')!.split('\n')).toHaveLength(1)
  })
})

import { jobHolds } from '@/lib/wallet-rules'
describe('jobHolds (no resend while a bulk job may still credit)', () => {
  const now = Date.parse('2026-12-15T12:00:00Z')
  it('holds running jobs and jobs stopped under 24 h ago, releases older ones', () => {
    expect(jobHolds({ status: 'running', finished_at: null }, now)).toBe(true)
    expect(jobHolds({ status: 'failed', finished_at: '2026-12-15T02:00:00Z' }, now)).toBe(true)
    expect(jobHolds({ status: 'failed', finished_at: '2026-12-14T11:00:00Z' }, now)).toBe(false)
    expect(jobHolds({ status: 'cancelled', finished_at: null }, now)).toBe(true)
  })
})

describe('startError', () => {
  it('turns Shopify bulk access denials into the dashboard step', () => {
    const m = startError(new Error('GraphQL errors: [{"message":"Access denied for bulkOperationRunMutation field."}]'))
    expect(m).toMatch(/^Waiting for Shopify: bulk writes are off/)
    expect(m).toMatch(/Bulk mutations/)
    expect(startError(new Error('Access denied for bulkOperationRunQuery field'))).toMatch(/Bulk queries/)
    expect(startError(new Error('Access denied for bulkOperationRunMutation'), 'SAADAA: Daily Reports')).toMatch(/Apps → SAADAA: Daily Reports → Settings/)
  })
  it('keeps other errors short', () => {
    expect(startError(new Error('x'.repeat(500)))).toHaveLength('Could not start: '.length + 200)
  })
})

describe('direct customer read (sheets of customer IDs)', () => {
  const G = (n: number) => `gid://shopify/Customer/${n}`
  it('reads IDs one by one only when every key is a customer ID', () => {
    expect(directIds(new Set([G(1), G(2)]))).toEqual([G(1), G(2)])
    expect(directIds(new Set([G(1), 'a@b.co']))).toBeNull()
    expect(directIds(new Set(['+919876543210']))).toBeNull()
    expect(directIds(new Set())).toBeNull()
    expect(directIds(new Set(Array.from({ length: 2001 }, (_, i) => G(i))))).toBeNull()
  })
  it('feeds a normal-query customer into the collector like the bulk file', () => {
    const col = customerCollector(new Set([G(7)]))
    addDirect(col, { id: G(7), email: 'X@Y.CO', phone: null, firstName: 'Asha', lastName: 'R', displayName: 'Asha R', metafield: { value: 'log' },
      storeCreditAccounts: { edges: [{ node: { id: 'gid://shopify/StoreCreditAccount/9', balance: { amount: '12.50', currencyCode: 'INR' } } }] } })
    const c = col.byId.get(G(7))!
    expect(c).toMatchObject({ email: 'x@y.co', balance: 12.5, accountId: 'gid://shopify/StoreCreditAccount/9', log: 'log' })
  })
})
