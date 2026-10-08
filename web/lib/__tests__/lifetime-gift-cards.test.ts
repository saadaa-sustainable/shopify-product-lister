/** "₹5,000+ customers": filters → segment query, names, chunks, the send's input check and its ledger rules. */
import {
  BATCH_CAP, SEND_CHUNK, cardsTotal, chunks, grantSplit, hasCard, initialName, lifetimeFilters, segmentQuery, sendInput,
} from '../giftcards-format'
import { customerGid, sendLifetimeCards } from '../lifetime-gift-cards'
import * as listerDb from '../lister-db'
import type { GiftCardProgram } from '../lister-db'
import type { ShopifyClient } from '../shopify-client'

jest.mock('../lister-db', () => ({
  claimGrant: jest.fn(), updateGrant: jest.fn(async () => true), upsertGiftCards: jest.fn(async () => new Map([['gid://shopify/GiftCard/1', 'c1']])),
  logGiftCardEvent: jest.fn(async () => {}), getProgram: jest.fn(), listGrantedCustomers: jest.fn(), countGrants: jest.fn(), listerDbEnabled: jest.fn(() => true),
  giftCustomersSyncedAt: jest.fn(async () => null), giftCustomerSpend: jest.fn(), storeGiftCustomers: jest.fn(async () => true),
}))
jest.mock('../change-log', () => ({ logChange: jest.fn(async () => {}) }))

describe('segmentQuery', () => {
  it('builds the Shopify segment query from the filters', () => {
    expect(segmentQuery({ spend: '5000', orders: 'any', period: 'all' })).toBe('amount_spent > 5000')
    expect(segmentQuery({ spend: '5000', orders: '3', period: 'all' })).toBe('amount_spent > 5000 AND number_of_orders >= 3')
    expect(segmentQuery({ spend: '10000', orders: 'any', period: 'all' })).toBe('amount_spent >= 10000')
    expect(segmentQuery({ spend: '10000', orders: '3', period: '180' })).toBe('amount_spent >= 10000 AND number_of_orders >= 3 AND last_order_date >= -180d')
    expect(segmentQuery({ spend: '5000', orders: 'any', period: '90' })).toBe('amount_spent > 5000 AND last_order_date >= -90d')
  })
})

describe('lifetimeFilters', () => {
  const p = (q: string) => lifetimeFilters(new URLSearchParams(q))
  it('defaults missing keys', () => expect(p('')).toEqual({ spend: '5000', orders: 'any', period: 'all', fresh: true }))
  it('reads every key', () => expect(p('spend=10000&orders=3&period=90&fresh=0')).toEqual({ spend: '10000', orders: '3', period: '90', fresh: false }))
  it('refuses anything else (no free text reaches the segment query)', () => {
    for (const q of ['spend=1', 'orders=2', 'period=30', 'fresh=yes', 'spend=5000 OR amount_spent > 0']) expect(p(q)).toBeNull()
  })
})

describe('names and money', () => {
  it('shows the last name as an initial only', () => {
    expect(initialName('Hemlata', 'Singh')).toBe('Hemlata S')
    expect(initialName('Dabhi', 'daxa')).toBe('Dabhi D')
    expect(initialName('Shabnam', null)).toBe('Shabnam')
    expect(initialName('Ashu sharma', 'Sharma')).toBe('Ashu S')
    expect(initialName('  ', ' singh ')).toBe('Customer S')
    expect(initialName(null, null)).toBe('Customer')
  })
  it('totals cards in rupees', () => {
    expect(cardsTotal(59646)).toBe('₹2,98,23,000')
    expect(cardsTotal(3, 250)).toBe('₹750')
    expect(cardsTotal(0)).toBe('₹0')
  })
  it('turns a segment member id into a customer gid', () => {
    expect(customerGid('gid://shopify/CustomerSegmentMember/6133007843574')).toBe('gid://shopify/Customer/6133007843574')
  })
})

describe('chunks and the batch cap', () => {
  it('splits a batch into requests of at most 50', () => {
    const ids = Array.from({ length: 123 }, (_, i) => `c${i}`)
    const parts = chunks(ids)
    expect(parts.map(p => p.length)).toEqual([50, 50, 23])
    expect(parts.flat()).toEqual(ids)
    expect(chunks([])).toEqual([])
    expect(SEND_CHUNK).toBe(50)
    expect(BATCH_CAP).toBe(500)
  })
})

describe('grant skip logic', () => {
  it('only issued / issuing grants block another card', () => {
    expect([null, 'failed', 'issued', 'issuing'].map(hasCard)).toEqual([false, false, true, true])
    const rows = [{ id: 'a', grant: null }, { id: 'b', grant: 'issued' }, { id: 'c', grant: 'failed' }, { id: 'd', grant: 'issuing' }]
    const s = grantSplit(rows)
    expect(s.send.map(r => r.id)).toEqual(['a', 'c'])
    expect(s.skip.map(r => r.id)).toEqual(['b', 'd'])
  })
})

describe('sendInput', () => {
  const ok = { customerIds: ['gid://shopify/Customer/1', 'gid://shopify/Customer/2'], batchId: '6f5dc179-d09d-4330-93ba-254f3f8a1599', confirm: true }
  it('accepts a confirmed request', () => expect(sendInput(ok)).toEqual({ value: { customerIds: ok.customerIds, batchId: ok.batchId } }))
  it('refuses the rest', () => {
    expect(sendInput({ ...ok, confirm: 'yes' })).toHaveProperty('error')
    expect(sendInput({ ...ok, batchId: 'x' })).toHaveProperty('error')
    expect(sendInput({ ...ok, customerIds: [] })).toHaveProperty('error')
    expect(sendInput({ ...ok, customerIds: Array.from({ length: 51 }, (_, i) => `gid://shopify/Customer/${i}`) })).toHaveProperty('error')
    expect(sendInput({ ...ok, customerIds: ['gid://shopify/Order/1'] })).toHaveProperty('error')
    expect(sendInput({ ...ok, customerIds: ['gid://shopify/Customer/1', 'gid://shopify/Customer/1'] })).toHaveProperty('error')
    expect(sendInput(null)).toHaveProperty('error')
  })
})

describe('sendLifetimeCards', () => {
  const claim = listerDb.claimGrant as jest.Mock
  const update = listerDb.updateGrant as jest.Mock
  const program = { id: 'p1', slug: 'lifetime_5000', name: '₹5,000+ customers', card_value: 500, validity_days: 60, min_order_value: 5000, note_prefix: 'Saadaa Thank You' } as GiftCardProgram
  const C = (n: number) => `gid://shopify/Customer/${n}`
  const card = (n: number) => ({ giftCardCreate: { giftCard: {
    id: `gid://shopify/GiftCard/${n}`, lastCharacters: 'ab1' + n, initialValue: { amount: '500.0' }, balance: { amount: '500.0' }, expiresOn: '2026-12-07',
    enabled: true, deactivatedAt: null, createdAt: '2026-10-08T00:00:00Z', customer: { id: C(n) }, note: 'Saadaa Thank You ₹500 for lifetime spend',
  }, userErrors: [] } })
  function shop(spent: Record<string, number>, create: (n: number) => unknown) {
    let creates = 0
    const graphql = jest.fn(async (q: string, v?: { ids?: string[] }) => {
      if (q.includes('nodes(ids')) return { nodes: (v?.ids ?? []).map(id => (id in spent ? { id, amountSpent: { amount: String(spent[id]) } } : null)) }
      if (q.includes('giftCardCreate')) return create(++creates)
      throw new Error(`unexpected query ${q.slice(0, 40)}`)
    })
    return { client: { graphql } as unknown as ShopifyClient, graphql }
  }
  const send = (client: ShopifyClient, ids: string[]) => sendLifetimeCards(client, { program, customerIds: ids, batchId: 'b1', actor: { name: 'Website', role: 'admin' }, now: new Date('2026-10-08T00:00:00Z') })
  beforeEach(() => { claim.mockReset(); update.mockClear() })

  it('claims, creates (no notification call), marks issued; skips taken and not-eligible', async () => {
    claim.mockResolvedValueOnce('claimed').mockResolvedValueOnce('taken')
    const { client, graphql } = shop({ [C(1)]: 5000.48, [C(2)]: 9000, [C(3)]: 4999 }, card)
    const r = await send(client, [C(1), C(2), C(3)])
    expect(r.issued).toEqual([{ customerId: C(1), giftCardId: 'gid://shopify/GiftCard/1', last4: 'ab11' }])
    expect(r.skipped).toEqual([{ customerId: C(2), reason: 'already-sent' }, { customerId: C(3), reason: 'not-eligible' }])
    expect(r.stopped).toBeNull()
    const create = graphql.mock.calls.find(([q]) => String(q).includes('giftCardCreate'))!
    expect(create[1]).toEqual({ input: { initialValue: '500.00', customerId: C(1), expiresOn: '2026-12-07', note: 'Saadaa Thank You ₹500 for lifetime spend' } })
    expect(String(create[0])).not.toContain('giftCardCode')
    expect(graphql.mock.calls.some(([q]) => String(q).includes('giftCardSendNotificationToCustomer'))).toBe(false)
    expect(update).toHaveBeenCalledWith('p1', C(1), { status: 'issued', gift_card_gid: 'gid://shopify/GiftCard/1', gift_card_id: 'c1' })
  })

  it('with the tables loaded: re-counts each customer from live orders and skips one that RTO took under the minimum', async () => {
    const synced = listerDb.giftCustomersSyncedAt as jest.Mock, spend = listerDb.giftCustomerSpend as jest.Mock, store = listerDb.storeGiftCustomers as jest.Mock
    synced.mockResolvedValueOnce('2026-10-08T00:00:00Z')
    spend.mockResolvedValueOnce(new Map([[C(1), 6000], [C(2), 6000]]))   // C(3) is not in the table
    claim.mockResolvedValue('claimed')
    const o = (id: number, cust: number, amount: string, tags: string[] = []) => ({
      id: `gid://shopify/Order/${id}`, name: `#${id}`, createdAt: '2026-01-01T00:00:00Z', updatedAt: null, cancelledAt: null, displayFinancialStatus: 'PAID',
      displayFulfillmentStatus: 'FULFILLED', test: false, tags, totalPriceSet: { shopMoney: { amount } }, totalRefundedSet: { shopMoney: { amount: '0' } },
      customer: { id: C(cust) }, lineItems: { nodes: [{ title: 'Kurta' }] },
    })
    const live: Record<string, unknown[]> = { '1': [o(11, 1, '3000'), o(12, 1, '3000')], '2': [o(21, 2, '3000'), o(22, 2, '3000', ['RTO'])] }
    let creates = 0
    const graphql = jest.fn(async (q: string, v?: { q?: string }) => {
      if (q.includes('orders(first: 250')) return { orders: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: live[String(v?.q).split(':')[1]] ?? [] } }
      if (q.includes('giftCardCreate')) return card(++creates)
      throw new Error(`unexpected query ${q.slice(0, 40)}`)
    })
    const r = await send({ graphql } as unknown as ShopifyClient, [C(1), C(2), C(3)])
    expect(r.issued.map(i => i.customerId)).toEqual([C(1)])
    expect(r.skipped).toEqual([{ customerId: C(2), reason: 'not-eligible' }, { customerId: C(3), reason: 'not-eligible' }])
    expect(graphql.mock.calls.some(([q]) => String(q).includes('amountSpent'))).toBe(false)
    expect(store).toHaveBeenCalledWith([], expect.arrayContaining([expect.objectContaining({ order_gid: 'gid://shopify/Order/22', counts: false, is_rto: true })]), [C(2)])
  })

  it('stops the request when the lock fails: nothing is issued without it', async () => {
    claim.mockResolvedValue('error')
    const { client, graphql } = shop({ [C(1)]: 6000, [C(2)]: 6000 }, card)
    const r = await send(client, [C(1), C(2)])
    expect(r.issued).toEqual([])
    expect(r.stopped).toMatch(/lock/)
    expect(claim).toHaveBeenCalledTimes(1)
    expect(graphql.mock.calls.some(([q]) => String(q).includes('giftCardCreate'))).toBe(false)
  })

  it('a refused card marks the grant failed and goes on; a lost reply stops and leaves the grant issuing', async () => {
    claim.mockResolvedValue('claimed')
    const refused = { giftCardCreate: { giftCard: null, userErrors: [{ message: 'Customer is invalid' }] } }
    const { client } = shop({ [C(1)]: 6000, [C(2)]: 6000, [C(3)]: 6000 }, n => {
      if (n === 1) return refused
      throw new Error('socket hang up')
    })
    const r = await send(client, [C(1), C(2), C(3)])
    expect(r.failed.map(f => f.customerId)).toEqual([C(1), C(2)])
    expect(update).toHaveBeenCalledWith('p1', C(1), { status: 'failed' })
    expect(update).not.toHaveBeenCalledWith('p1', C(2), expect.anything())
    expect(r.stopped).toMatch(/No reply/)
    expect(claim).toHaveBeenCalledTimes(2)   // C(3) never claimed
  })
})
