/** "₹5,000+ customers" tables: the RTO rule, what counts, names, the bulk JSONL reader and the list query args. */
import {
  bulkOrders, countedSpend, customerRow, isRefundTagged, isRto, lineSummary, listArgs, orderRow, pageOffset, skipReason, type RawOrder,
} from '../gift-card-customers'
import { initialName } from '../giftcards-format'
import { rangeBounds } from '../date-range'

const order = (o: Partial<RawOrder> = {}): RawOrder => ({
  id: 'gid://shopify/Order/1', name: '#1001', createdAt: '2026-01-02T03:04:05Z', updatedAt: '2026-01-03T00:00:00Z', cancelledAt: null,
  displayFinancialStatus: 'PAID', displayFulfillmentStatus: 'FULFILLED', test: false, tags: ['Delivered', 'GoKwik'],
  totalPriceSet: { shopMoney: { amount: '1499.00' } }, totalRefundedSet: { shopMoney: { amount: '0.0' } },
  customer: { id: 'gid://shopify/Customer/7' }, items: ['Kurta', 'Pants'], ...o,
})

describe('RTO rule', () => {
  it('matches the RTO tag and its suffixed forms, any case', () => {
    for (const t of ['RTO', 'rto', ' Rto ', 'RTO Delivered', 'rto-initiated', 'RTO_received']) expect(isRto(['VF', t])).toBe(true)
  })
  it('leaves out failed-attempt and look-alike tags', () => {
    for (const t of ['Undelivered', 'Delivered', 'IN-TRANSIT', 'Return', 'RTOX', 'pre-rto', 'Non_Returnable']) expect(isRto([t])).toBe(false)
    expect(isRto([])).toBe(false)
  })
  it('reads off-Shopify refunds from the Return Prime tags', () => {
    expect(isRefundTagged(['Return', 'Refund_credited'])).toBe(true)
    expect(isRefundTagged(['refund_initiated'])).toBe(true)
    expect(isRefundTagged(['Return', 'Exchange', 'Refund'])).toBe(false)
  })
})

describe('what counts', () => {
  it('a normal order counts its total', () => {
    const r = orderRow(order(), 'now')
    expect(r).toMatchObject({ counts: true, skip_reason: null, is_rto: false, counted_amount: 1499, total: 1499, refunded: 0, customer_gid: 'gid://shopify/Customer/7', line_summary: 'Kurta, Pants', synced_at: 'now' })
  })
  it('nets out a Shopify part refund', () => {
    expect(orderRow(order({ totalRefundedSet: { shopMoney: { amount: '499.50' } } }), 'now')).toMatchObject({ counts: true, counted_amount: 999.5 })
  })
  it('test, cancelled, RTO and refunded orders count 0, test first', () => {
    expect(skipReason(order({ test: true, cancelledAt: '2026-01-02T00:00:00Z' }))).toBe('test')
    expect(skipReason(order({ cancelledAt: '2026-01-02T00:00:00Z', tags: ['RTO'] }))).toBe('cancelled')
    expect(skipReason(order({ tags: ['RTO', 'Refund_credited'] }))).toBe('rto')
    expect(skipReason(order({ tags: ['Return', 'Refund_credited'] }))).toBe('refunded')
    expect(skipReason(order({ totalRefundedSet: { shopMoney: { amount: '1499.00' } } }))).toBe('refunded')
    const rto = orderRow(order({ tags: ['IN-TRANSIT', 'RTO'], displayFinancialStatus: 'PENDING' }), 'now')
    expect(rto).toMatchObject({ counts: false, skip_reason: 'rto', is_rto: true, counted_amount: 0, total: 1499 })
  })
  it('sums only what counts (what recompute_gift_card_customers does)', () => {
    const rows = [order(), order({ tags: ['RTO'] }), order({ totalPriceSet: { shopMoney: { amount: '4000.10' } } })].map(o => orderRow(o, 'now'))
    expect(countedSpend(rows)).toBe(5499.1)
    expect(countedSpend([])).toBe(0)
  })
  it('keeps the item summary short', () => {
    expect(lineSummary(['a', 'b', 'c', 'd', 'e', 'f'])).toBe('a, b, c, d, e')
    const long = lineSummary(['x'.repeat(150), 'y'.repeat(150)])
    expect(long.length).toBe(200)
    expect(long.endsWith('…')).toBe(true)
  })
})

describe('customer row', () => {
  it('first word of the first name + last initial, city in title case, never email or phone', () => {
    const node = { id: 'gid://shopify/Customer/7', firstName: 'Hemlata devi', lastName: 'singh', amountSpent: { amount: '5600.40' }, defaultAddress: { city: ' NEW DELHI ' }, email: 'x@y.z', phone: '+91' }
    const row = customerRow(node, initialName(node.firstName, node.lastName))
    expect(row).toEqual({ customer_gid: 'gid://shopify/Customer/7', display_name: 'Hemlata S', city: 'New Delhi', shopify_spent: 5600.4 })
    expect(customerRow({ ...node, defaultAddress: null }, 'Customer').city).toBeNull()
  })
})

describe('bulk JSONL', () => {
  const line = (o: object) => JSON.stringify(o)
  it('groups line items under their order and keeps only candidates', () => {
    const keep = new Set(['gid://shopify/Customer/7'])
    const g = bulkOrders(id => keep.has(id))
    const a = order({ id: 'gid://shopify/Order/1' }), b = order({ id: 'gid://shopify/Order/2', customer: { id: 'gid://shopify/Customer/9' } })
    const c = order({ id: 'gid://shopify/Order/3' }), d = order({ id: 'gid://shopify/Order/4', customer: null })
    const strip = ({ items: _, ...o }: RawOrder) => o
    const out = [
      line(strip(a)), line({ title: 'Kurta', __parentId: a.id }), line({ title: 'Pants', __parentId: a.id }),
      line(strip(b)), line({ title: 'Shirt', __parentId: b.id }),
      '',
      line(strip(d)),
      line(strip(c)), ...['1', '2', '3', '4', '5', '6'].map(t => line({ title: t, __parentId: c.id })),
    ].map(l => g.line(l)).filter(Boolean) as RawOrder[]
    const last = g.end()
    expect(out.map(o => [o.id, o.items])).toEqual([['gid://shopify/Order/1', ['Kurta', 'Pants']]])
    expect(last?.id).toBe('gid://shopify/Order/3')
    expect(last?.items).toEqual(['1', '2', '3', '4', '5'])
    expect(g.end()).toBeNull()
  })
})

describe('list query args', () => {
  it('maps the filters onto the SQL function', () => {
    expect(listArgs({ spend: '5000', orders: 'any', fresh: true }, 'p1', 0)).toEqual(
      { p_min: 5000, p_min_inclusive: false, p_min_orders: 0, p_fresh: true, p_offset: 0, p_limit: 50, p_program: 'p1' })
    expect(listArgs({ spend: '10000', orders: '3', fresh: false }, null, 100, 0)).toEqual(
      { p_min: 10000, p_min_inclusive: true, p_min_orders: 3, p_fresh: false, p_offset: 100, p_limit: 0 })
  })
  it('adds the period bounds (→ the range function) only when set', () => {
    const f = { spend: '5000', orders: 'any', fresh: true } as const
    expect(listArgs(f, null, 0, 50, rangeBounds({ from: '2026-01-01', to: '2026-03-31' }))).toMatchObject(
      { p_from: '2025-12-31T18:30:00.000Z', p_to: '2026-03-31T18:29:59.999Z' })
    const open = listArgs(f, null, 0, 50, rangeBounds({ from: '2026-01-01', to: '' }))
    expect(open.p_from).toBe('2025-12-31T18:30:00.000Z')
    expect('p_to' in open).toBe(false)
    const none = listArgs(f, null, 0, 50, rangeBounds({ from: '', to: '' }))
    expect('p_from' in none || 'p_to' in none).toBe(false)
  })
  it('reads table cursors and nothing else', () => {
    expect(pageOffset('o150')).toBe(150)
    expect([null, '', 'eyJsYXN0IjoxfQ==', 'o', 'o-1', 'o12345678'].map(pageOffset)).toEqual([0, 0, 0, 0, 0, 0])
  })
})
