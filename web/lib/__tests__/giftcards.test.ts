import { cardStatus, programOf, readiness, sagunStage, stageCounts, toRow, totals, type GiftCardRow, type SagunListOrder } from '../giftcards'
import { dayText, inr, monthText } from '../giftcards-format'
import type { GiftCardOrder } from '../lister-db'

const TODAY = '2026-10-07'
const raw = (o: Partial<Parameters<typeof toRow>[0]> = {}) => ({
  id: 'gid://shopify/GiftCard/1', lastCharacters: '2024', initialValue: { amount: '500.0' }, balance: { amount: '500.0' },
  expiresOn: null, enabled: true, createdAt: '2024-12-21T10:00:00Z', customer: { id: 'gid://shopify/Customer/9' }, note: null, ...o,
})
const card = (o: Partial<Parameters<typeof toRow>[0]> = {}) => toRow(raw(o), TODAY)

const order = (o: Partial<SagunListOrder> = {}): SagunListOrder => ({
  id: 'gid://shopify/Order/1', name: '#1568108', createdAt: '2026-10-06T09:42:16Z', tags: ['GoKwik'], cancelledAt: null,
  displayFinancialStatus: 'PAID', customer: { id: 'gid://shopify/Customer/9' }, fulfillments: [],
  shippingAddress: { city: 'JAIPUR' }, totalPriceSet: { shopMoney: { amount: '2299.0' } },
  lineItems: { nodes: [{ title: 'Saadaa Sagun - ₹500.00', product: { id: 'gid://shopify/Product/10331064959222' } }] },
  metafield: null, ...o,
})

describe('gift card program', () => {
  it('is Saadaa Sagun only when the note starts with it (the PR #52 note)', () => {
    expect(programOf('Saadaa Sagun ₹500 for order #1568108')).toBe('Saadaa Sagun')
    expect(programOf('  Saadaa Sagun ₹500 for order #1')).toBe('Saadaa Sagun')
    expect(programOf('Refund credit by Return Prime for RET175')).toBe('Manual')
    expect(programOf('Test of Saadaa Sagun')).toBe('Manual')
    expect(programOf(null)).toBe('Manual')
    expect(programOf('')).toBe('Manual')
  })

  it('status: off when disabled, expired after the expiry day (IST), else active', () => {
    expect(cardStatus({ enabled: false, expiresOn: null }, TODAY)).toBe('off')
    expect(cardStatus({ enabled: true, expiresOn: '2026-10-06' }, TODAY)).toBe('expired')
    expect(cardStatus({ enabled: true, expiresOn: TODAY }, TODAY)).toBe('active')
    expect(cardStatus({ enabled: true, expiresOn: null }, TODAY)).toBe('active')
  })
})

describe('totals', () => {
  it('counts every card, sums the balance of active cards only', () => {
    const cards: GiftCardRow[] = [
      card({ balance: { amount: '2297.0' } }),
      card({ balance: { amount: '1199.0' }, initialValue: { amount: '599.5' } }),
      card({ balance: { amount: '566.34' } }),
      card({ balance: { amount: '500.0' }, enabled: false }),
      card({ balance: { amount: '100.0' }, expiresOn: '2026-01-01' }),
    ]
    expect(totals(cards)).toEqual({ count: 5, active: 3, unspent: 4062.34, off: 1 })
    expect(totals([])).toEqual({ count: 0, active: 0, unspent: 0, off: 0 })
  })
})

describe('Sagun order stage', () => {
  const sent = card({ id: 'gid://shopify/GiftCard/7', lastCharacters: 'ab12', note: 'Saadaa Sagun ₹500 for order #1568108' })
  const spent = card({ id: 'gid://shopify/GiftCard/8', lastCharacters: 'cd34', balance: { amount: '120.0' } })
  const cards = new Map([sent, spent].map(c => [c.id, c]))
  const delivered = { tags: ['Delivered'], fulfillments: [{ displayStatus: 'DELIVERED' }] }

  it('waits for delivery until both the tag and the fulfillment say delivered', () => {
    const r = sagunStage(order(), cards)
    expect([r.stage, r.status, r.steps]).toEqual(['wait', 'Waiting for delivery', [true, false, false, false]])
    expect(sagunStage(order({ tags: ['Delivered'] }), cards).stage).toBe('wait')
    const due = sagunStage(order(delivered), cards)
    expect([due.stage, due.status, due.steps]).toEqual(['wait', 'Delivered · card not made yet', [true, true, false, false]])
  })

  it('sent / redeemed read the card the order points at', () => {
    const s = sagunStage(order({ tags: ['Delivered', 'sagun-gc-sent'], metafield: { value: sent.id } }), cards)
    expect([s.stage, s.status, s.card, s.steps]).toEqual(['sent', 'Sent', 'ab12', [true, true, true, false]])
    const u = sagunStage(order({ tags: ['Delivered', 'sagun-gc-sent'], metafield: { value: spent.id } }), cards)
    expect([u.stage, u.status, u.steps]).toEqual(['used', 'Redeemed · ₹380 used', [true, true, true, true]])
  })

  it('turned off when revoked, not eligible when cancelled / refunded / no customer', () => {
    const off = sagunStage(order({ tags: ['sagun-gc-sent', 'sagun-gc-revoked'], cancelledAt: '2026-10-08T00:00:00Z', metafield: { value: sent.id } }), cards)
    expect([off.stage, off.status, off.card]).toEqual(['off', 'Turned off · cancelled', 'ab12'])
    expect(sagunStage(order({ tags: ['sagun-gc-sent', 'sagun-gc-revoked'], displayFinancialStatus: 'PARTIALLY_REFUNDED' }), cards).status).toBe('Turned off · refunded')
    const c = sagunStage(order({ cancelledAt: '2026-10-06T11:20:42Z', displayFinancialStatus: 'VOIDED' }), cards)
    expect([c.stage, c.status, c.tone, c.steps]).toEqual(['not', 'Not eligible · cancelled', 'muted', [true, false, false, false]])
    expect(sagunStage(order({ displayFinancialStatus: 'REFUNDED' }), cards).status).toBe('Not eligible · refunded')
    // cancelled and refunded (#1568155) reads refunded
    expect(sagunStage(order({ cancelledAt: '2026-10-06T11:20:24Z', displayFinancialStatus: 'REFUNDED' }), cards).status).toBe('Not eligible · refunded')
    expect(sagunStage(order({ ...delivered, customer: null }), cards).status).toBe('Not eligible · no customer')
  })

  it('reads the ledger row when there is one: issuing (stale after 1 h), failed, issued without the tag', () => {
    const now = new Date('2026-10-08T21:00:00Z')
    const issue = (o: Partial<GiftCardOrder>): GiftCardOrder => ({
      id: 'g', program: 'saadaa_sagun', order_gid: 'gid://shopify/Order/1', order_name: '#1568108', customer_gid: null, status: 'issuing',
      gift_card_gid: null, gift_card_id: null, program_id: null, amount: 500, currency: 'INR', expires_on: null, notified: false, not_eligible_reason: null, revoke_reason: null,
      used_before_revoke: null, run_id: null, claimed_at: '2026-10-08T20:30:00Z', issued_at: null, revoked_at: null, updated_at: '', ...o,
    })
    const o = order(delivered)
    expect(sagunStage(o, cards, issue({}), now).status).toBe('Card being made')
    const stale = sagunStage(o, cards, issue({ claimed_at: '2026-10-08T19:30:00Z' }), now)
    expect([stale.stage, stale.status, stale.tone]).toEqual(['wait', 'Card may exist · check in Shopify', 'warn'])
    expect(sagunStage(o, cards, issue({ status: 'failed' }), now).status).toBe('Card failed · retried tonight')
    const s = sagunStage(o, cards, issue({ status: 'issued', gift_card_gid: sent.id }), now)
    expect([s.stage, s.card]).toEqual(['sent', 'ab12'])
    expect(sagunStage(o, cards, issue({ status: 'revoked', gift_card_gid: sent.id }), now).stage).toBe('off')
    expect(sagunStage(o, cards, null, now).status).toBe('Delivered · card not made yet')
    const r = sagunStage(o, cards, issue({ status: 'revoked', gift_card_gid: spent.id, notified: true, issued_at: '2026-10-08T20:30:02Z' }), now)
    expect([r.deliveredAt, r.emailedAt, r.cardValue, r.used]).toEqual(['2026-10-08T20:30:00Z', '2026-10-08T20:30:02Z', 500, 380])
  })

  it('keeps the order facts and counts each stage', () => {
    const r = sagunStage(order(), cards)
    expect([r.order, r.city, r.value, r.card]).toEqual(['#1568108', 'JAIPUR', 2299, null])
    const t = sagunStage(order({
      customer: { id: 'c', displayName: 'Devesh Bhargava' }, cancelReason: 'CUSTOMER', totalDiscountsSet: { shopMoney: { amount: '700.0' } },
      discountCodes: ['nector_38d7'], paymentGatewayNames: ['cash_on_delivery'], displayFulfillmentStatus: 'UNFULFILLED',
      lineItems: { nodes: [{ title: 'Men Black Linen Shirt', product: null, quantity: 1 }, { title: 'Saadaa Sagun - ₹500.00', product: null, quantity: 1 }] },
    }), cards)
    expect([t.customer, t.discount, t.discountLabel, t.gateways, t.fulfillment, t.items, t.itemNames, t.cancelReason, t.deliveredAt, t.cardValue])
      .toEqual(['Devesh Bhargava', 700, 'Nector', ['cash_on_delivery'], 'UNFULFILLED', 2, 'Linen shirt + Sagun', 'CUSTOMER', null, null])
    const rows = [order(), order({ cancelledAt: 'x' }), order({ displayFinancialStatus: 'REFUNDED' })].map(o => sagunStage(o, cards))
    expect(stageCounts(rows)).toEqual({ all: 3, wait: 1, sent: 0, used: 0, off: 0, not: 2 })
  })
})

describe('readiness + formatting', () => {
  it('ticks gift card access from the token scopes; the last check follows the program status', () => {
    const on = readiness(['read_gift_cards', 'write_gift_cards'])
    expect(on.map(c => c.ok)).toEqual([true, true, false, false, false])
    expect(on[4]).toEqual({ ok: false, t: 'Program live', d: 'draft · set it live in Edit program' })
    expect(readiness([], 'live')[4].ok).toBe(true)
    expect(readiness(['read_gift_cards'])[0]).toEqual({ ok: false, t: 'Gift card access', d: 'needs the write_gift_cards scope' })
  })

  it('formats rupees and IST dates', () => {
    expect(inr(10216.09)).toBe('₹10,216.09')
    expect(inr(2297)).toBe('₹2,297')
    expect(inr(3895.5)).toBe('₹3,895.50')
    expect(dayText('2026-12-31')).toBe('31 Dec 2026')
    expect(dayText('2026-10-06T20:00:00Z', false)).toBe('07 Oct')   // 01:30 IST next day
    expect(monthText('2021-07-02T10:00:00Z')).toBe('Jul 2021')
  })
})
