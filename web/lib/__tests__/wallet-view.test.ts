import { alreadyGiven, customerMessage, dayFigures, type ViewLine } from '@/lib/wallet-view'

const line = (o: Partial<ViewLine>): ViewLine => ({ direction: 'credit', kind: 'goodwill', amount: 200, status: 'synced', order_ref: '#1601204', actor: 'a@saadaa.in', source: 'lister', created_at: '2026-12-28T05:00:00Z', customer_gid: 'c1', ...o })
const today = '2026-12-28'

test('alreadyGiven: same order, pending counts, refused and taken-back do not', () => {
  expect(alreadyGiven([line({})], '#1601204', today)).not.toBeNull()
  expect(alreadyGiven([line({ status: 'pending' })], '#1601204', today)).not.toBeNull()
  expect(alreadyGiven([line({ status: 'failed' })], '#1601204', today)).toBeNull()
  expect(alreadyGiven([line({ direction: 'debit' }), line({})], '#1601204', today)).toBeNull()
  expect(alreadyGiven([line({})], '#9999', today)).toBeNull()
})

test('alreadyGiven: no order looks at today only', () => {
  expect(alreadyGiven([line({ order_ref: null })], null, today)).not.toBeNull()
  expect(alreadyGiven([line({ order_ref: null, created_at: '2026-12-20T05:00:00Z' })], null, today)).toBeNull()
})

test('dayFigures: today in India, synced only, own lines for a member, flags a full page', () => {
  const rows = [line({}), line({ direction: 'debit', amount: 50 }), line({ status: 'pending' }), line({ actor: 'b@saadaa.in', customer_gid: 'c2' }), line({ source: 'shopify', kind: 'spent', direction: 'debit' })]
  expect(dayFigures(rows, 5, today)).toMatchObject({ given: 400, credits: 2, taken: 50, customers: ['c1', 'c2'], more: false })
  expect(dayFigures(rows, 90, today, 'a@saadaa.in')).toMatchObject({ given: 200, credits: 1, customers: ['c1'], more: true })
  expect(dayFigures([line({ created_at: '2026-12-27T17:00:00Z' })], 1, today).credits).toBe(0)
})

test('customerMessage', () => {
  expect(customerMessage({ name: 'Anita Sharma', amount: 200, order: '#1601204', balance: 420.5, expires: null }))
    .toBe('Hi Anita, ₹200 store credit is in your SAADAA account for order #1601204. Your balance is ₹420.50. It never expires. Sign in at checkout to use it.')
})
