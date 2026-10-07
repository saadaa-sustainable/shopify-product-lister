import {
  revokeNote, expiresOnIST, giftCardInput, hasSagunLine, issueDecision, revokeDecision, SAGUN_PRODUCT_ID, type SagunOrder } from '../sagun-gift-cards'
import { taskLine } from '../nightly-view'
import { isSiteChange } from '../master-change-log'

const order = (o: Partial<SagunOrder> = {}): SagunOrder => ({
  id: 'gid://shopify/Order/1', name: '#1568108', tags: ['Delivered', 'GoKwik'], cancelledAt: null, displayFinancialStatus: 'PAID',
  customer: { id: 'gid://shopify/Customer/9' }, fulfillments: [{ displayStatus: 'DELIVERED' }],
  lineItems: { nodes: [{ title: 'Men Grey Cotton Pant', product: { id: 'gid://shopify/Product/2' } }, { title: 'Saadaa Sagun - ₹500.00', product: { id: SAGUN_PRODUCT_ID } }] },
  metafield: null, ...o,
})

describe('Sagun gift cards', () => {
  it('finds the Sagun line by product id, else by title', () => {
    expect(hasSagunLine(order())).toBe(true)
    expect(hasSagunLine(order({ lineItems: { nodes: [{ title: 'Saadaa Sagun - ₹500.00', product: null }] } }))).toBe(true)
    expect(hasSagunLine(order({ lineItems: { nodes: [{ title: 'Gift', product: { id: 'gid://shopify/Product/10331064959222' } }] } }))).toBe(true)
    expect(hasSagunLine(order({ lineItems: { nodes: [{ title: 'Men Grey Cotton Pant', product: { id: 'gid://shopify/Product/2' } }] } }))).toBe(false)
    // a bought ₹500 Saadaa Sagun gift card already gets its card from Shopify — no second, free one
    const paid = { shopMoney: { amount: '500.0' } }, free = { shopMoney: { amount: '0.0' } }
    expect(hasSagunLine(order({ lineItems: { nodes: [{ title: 'Saadaa Sagun', product: { id: SAGUN_PRODUCT_ID }, originalUnitPriceSet: paid }] } }))).toBe(false)
    expect(hasSagunLine(order({ lineItems: { nodes: [{ title: 'Saadaa Sagun - ₹500.00', product: { id: 'gid://shopify/Product/10331064959222' }, originalUnitPriceSet: free }] } }))).toBe(true)
  })

  it('the Delivered tag is the signal (owner tags by hand: no fulfillment needed)', () => {
    expect(issueDecision(order())).toEqual({ issue: true })
    expect(issueDecision(order({ tags: ['GoKwik'] }))).toEqual({ issue: false, reason: 'no-delivered-tag' })
    expect(issueDecision(order({ fulfillments: [{ displayStatus: 'IN_TRANSIT' }] }))).toEqual({ issue: true })
    expect(issueDecision(order({ fulfillments: [] }))).toEqual({ issue: true })
  })

  it('both Delivered and Undelivered tags: the fulfillment decides', () => {
    const both = ['Delivered', 'Undelivered']
    expect(issueDecision(order({ tags: both }))).toEqual({ issue: true })
    expect(issueDecision(order({ tags: both, fulfillments: [{ displayStatus: 'ATTEMPTED_DELIVERY' }] }))).toEqual({ issue: false, reason: 'not-delivered' })
    expect(issueDecision(order({ tags: ['Delivered', 'RTO'], fulfillments: [] }))).toEqual({ issue: false, reason: 'not-delivered' })
  })

  it('skips cancelled, refunded, already sent and customer-less orders', () => {
    expect(issueDecision(order({ cancelledAt: '2026-10-06T11:20:42Z' }))).toEqual({ issue: false, reason: 'cancelled' })
    for (const f of ['REFUNDED', 'PARTIALLY_REFUNDED', 'VOIDED'])
      expect(issueDecision(order({ displayFinancialStatus: f }))).toEqual({ issue: false, reason: 'refunded' })
    expect(issueDecision(order({ displayFinancialStatus: 'PENDING' }))).toEqual({ issue: true })   // COD, delivered
    expect(issueDecision(order({ tags: ['Delivered', 'sagun-gc-sent'] }))).toEqual({ issue: false, reason: 'already-sent' })
    expect(issueDecision(order({ customer: null }))).toEqual({ issue: false, reason: 'no-customer' })
    // the free ₹0 product is also on the Online Store: a small order must not earn a card
    const pant = (amount: string, currentQuantity = 1) => ({ title: 'Men Grey Cotton Pant', product: { id: 'gid://shopify/Product/2' }, originalUnitPriceSet: { shopMoney: { amount } }, currentQuantity })
    const sagun = { title: 'Saadaa Sagun - ₹500.00', product: { id: SAGUN_PRODUCT_ID }, originalUnitPriceSet: { shopMoney: { amount: '0.0' } }, currentQuantity: 1 }
    expect(issueDecision(order({ lineItems: { nodes: [pant('399.0'), sagun] } }), 1499)).toEqual({ issue: false, reason: 'below-min-order' })
    expect(issueDecision(order({ lineItems: { nodes: [pant('1499.0'), sagun] } }), 1499)).toEqual({ issue: true })
    expect(issueDecision(order({ lineItems: { nodes: [pant('899.0', 2), sagun] } }), 1499)).toEqual({ issue: true })
    expect(issueDecision(order({ lineItems: { nodes: [pant('899.0', 1), sagun] } }), 1499)).toEqual({ issue: false, reason: 'below-min-order' })   // one returned
  })

  it('expires 60 days after today in IST', () => {
    expect(expiresOnIST(new Date('2026-10-07T12:00:00Z'))).toBe('2026-12-06')
    // 20:30 UTC on 7 Oct is already 8 Oct 02:00 in IST
    expect(expiresOnIST(new Date('2026-10-07T20:30:00Z'))).toBe('2026-12-07')
    expect(expiresOnIST(new Date('2026-12-31T18:29:00Z'), 1)).toBe('2027-01-01')
  })

  it('builds the giftCardCreate input', () => {
    expect(giftCardInput(order(), new Date('2026-10-07T12:00:00Z'))).toEqual({
      initialValue: '500.00', customerId: 'gid://shopify/Customer/9', expiresOn: '2026-12-06', note: 'Saadaa Sagun ₹500 for order #1568108',
    })
  })

  it('revokes sent, unrevoked cards on cancelled or refunded orders', () => {
    const sent = ['Delivered', 'sagun-gc-sent']
    expect(revokeDecision(order({ tags: sent, cancelledAt: '2026-10-08T00:00:00Z' }))).toBe(true)
    expect(revokeDecision(order({ tags: sent, displayFinancialStatus: 'PARTIALLY_REFUNDED' }))).toBe(true)
    expect(revokeDecision(order({ tags: sent, displayFinancialStatus: 'REFUNDED' }))).toBe(true)
    expect(revokeDecision(order({ tags: sent }))).toBe(false)
    expect(revokeDecision(order({ tags: [...sent, 'sagun-gc-revoked'], displayFinancialStatus: 'REFUNDED' }))).toBe(false)
    expect(revokeDecision(order({ displayFinancialStatus: 'REFUNDED' }))).toBe(false)
  })

  it('summarises a nightly run and stays out of the master change log', () => {
    expect(taskLine('nightly.sagun_gift_cards', { issued: [{}, {}], revoked: [{}], usedBeforeRefund: ['#1'], skipped: { 'not-delivered': ['#2', '#3'], cancelled: ['#4'] } }, 'ok'))
      .toBe('Issued 2 · revoked 1 · 1 used before refund · skipped: not delivered 2, cancelled 1')
    expect(taskLine('nightly.sagun_gift_cards', { issued: [], revoked: [], skipped: {} }, 'ok')).toBe('Issued 0 · revoked 0')
    expect(isSiteChange('Sagun gift card issued')).toBe(false)
  })

  it('turned-off note: reason appended once', () => {
    const now = new Date('2026-10-07T17:30:00Z')
    expect(revokeNote('Saadaa Sagun ₹500 for order #1569849', 'cancelled', now)).toBe('Saadaa Sagun ₹500 for order #1569849 · Turned off 07 Oct 2026 — order cancelled')
    expect(revokeNote(null, 'partially_refunded', now, 200)).toBe('Turned off 07 Oct 2026 — order partly refunded (₹200 used before)')
    expect(revokeNote('x · Turned off 07 Oct 2026 — order cancelled', 'refunded', now)).toBeNull()
  })
})
