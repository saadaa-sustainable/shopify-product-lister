import {
  buildTimeline, cardBadge, cleanMessage, discountLabel, fulfilmentBadge, gatewayText, headline, itemsSummary, journeyTimes,
  paymentBadge, paymentChip, shortName, type ListerEvent, type ShopifyEvent,
} from '../giftcards-order'
import { dateTimeText, timeText } from '../giftcards-format'

describe('IST times', () => {
  it('reads UTC timestamps in IST', () => {
    expect(timeText('2026-10-07T17:11:01Z')).toBe('10:41 PM')
    expect(timeText('2026-10-07T17:11:01Z', true)).toBe('10:41:01 PM')
    expect(timeText('2026-10-06T18:35:00Z')).toBe('12:05 AM')        // next day in IST
    expect(timeText('2026-10-07T06:30:00Z')).toBe('12:00 PM')
    expect(dateTimeText('2026-10-07T17:11:01Z')).toBe('07 Oct, 10:41 PM')
    expect(dateTimeText('2026-10-06T18:35:00Z', true)).toBe('07 Oct 2026, 12:05 AM')
  })
})

describe('badges', () => {
  it('payment: financial status + short gateway', () => {
    expect(gatewayText(['cash_on_delivery'])).toBe('COD')
    expect(gatewayText(['Cash on Delivery (COD)'])).toBe('COD')
    expect(gatewayText(['Gokwik PPCOD'])).toBe('Part COD')
    expect(gatewayText(['Gokwik UPI'])).toBe('UPI')
    expect(gatewayText(['Razorpay Secure'])).toBe('Prepaid')
    expect(gatewayText([])).toBe('')
    expect(paymentBadge('VOIDED', ['cash_on_delivery'])).toEqual({ text: 'Voided · COD', tone: 'grey' })
    expect(paymentBadge('PAID', ['Gokwik UPI'])).toEqual({ text: 'Paid · UPI', tone: 'ok' })
    expect(paymentBadge('PENDING', [])).toEqual({ text: 'Pending', tone: 'warn' })
    expect(paymentChip('VOIDED', ['cash_on_delivery'], true)).toEqual({ text: 'COD · voided on cancel', tone: 'off' })
    expect(fulfilmentBadge('UNFULFILLED')).toEqual({ text: 'Unfulfilled', tone: 'warn' })
    expect(fulfilmentBadge('PARTIALLY_FULFILLED').text).toBe('Partially fulfilled')
  })

  it('card status per stage', () => {
    expect(cardBadge({ stage: 'sent', used: 0 })).toEqual({ text: 'Sent', tone: 'ok' })
    expect(cardBadge({ stage: 'used', used: 380 }).text).toBe('Redeemed ₹380')
    expect(cardBadge({ stage: 'off', used: 0 })).toEqual({ text: 'Off · ₹0 used', tone: 'off' })
    expect(cardBadge({ stage: 'not', used: null }).text).toBe('Not eligible')
    expect(cardBadge({ stage: 'wait', used: null }).text).toBe('Waiting')
  })

  it('headline, discounts and item names', () => {
    expect(headline({ stage: 'off', status: 'Turned off · cancelled' })).toEqual(['Card turned off', 'order cancelled'])
    expect(headline({ stage: 'not', status: 'Not eligible · refunded' })).toEqual(['Not eligible', 'refunded'])
    expect(headline({ stage: 'wait', status: 'Waiting for delivery' })).toEqual(['Waiting for delivery', ''])
    expect(discountLabel(['nector_38d7c949-db9c'])).toBe('Nector')
    expect(discountLabel(['GET2', 'nector_x'])).toBe('GET2 + Nector')
    expect(discountLabel([])).toBe('discount')
    expect(shortName('Men Black 100% Full Sleeve Linen Shirt')).toBe('Linen shirt')
    expect(shortName('Saadaa Sagun - ₹500.00')).toBe('Sagun')
    expect(itemsSummary([{ title: 'Saadaa Sagun - ₹500.00', quantity: 1 }, { title: 'Men Black 100% Full Sleeve Linen Shirt', quantity: 1 }]))
      .toEqual({ count: 2, names: 'Linen shirt + Sagun' })
    expect(itemsSummary([{ title: 'A Linen Shirt', quantity: 2 }, { title: 'B Cotton Kurta' }, { title: 'Saadaa Sagun' }]))
      .toEqual({ count: 4, names: 'Linen shirt + 2 more' })
  })
})

describe('timeline', () => {
  const ev = (createdAt: string, action: string, message: string, appTitle: string | null = 'gokwik'): ShopifyEvent =>
    ({ createdAt, action, message, appTitle, attributeToApp: true })
  const shop: ShopifyEvent[] = [
    ev('2026-10-07T17:11:01Z', 'placed', 'Devesh Bhargava placed this order on gokwik.'),
    ev('2026-10-07T17:11:01Z', 'confirmation_number_generated', 'Confirmation #F4TP8ZPYZ was generated for this order.'),
    ev('2026-10-07T17:11:02Z', 'sale_pending', 'A ₹2,299.00 INR payment is pending on Cash On Delivery.'),
    ev('2026-10-07T17:11:02Z', 'mail_sent', 'gokwik sent an order confirmation email to Devesh Bhargava (someone@example.com).'),
    ev('2026-10-07T17:11:02Z', 'confirmed', 'Received new order <a href="https://x/admin/orders/1">#1569849</a> by Devesh Bhargava.', null),
    ev('2026-10-07T17:28:53Z', 'refund_created', 'Refunded 2 items.', 'Codify - Order Cancel'),
    ev('2026-10-07T17:28:53Z', 'cancelled', 'Codify - Order Cancel canceled this order.', 'Codify - Order Cancel'),
  ]
  const le = (created_at: string, event: string, meta: object = {}, amount: number | null = null): ListerEvent =>
    ({ created_at, event, actor: 'instant', amount, meta })
  const lister: ListerEvent[] = [
    le('2026-10-07T17:11:31Z', 'claimed', { order: '#1569849' }, 500),
    le('2026-10-07T17:11:33Z', 'issued', { last: 'ahc8', order: '#1569849' }, 500),
    le('2026-10-07T17:11:35Z', 'emailed', { order: '#1569849' }),
    le('2026-10-07T17:29:01Z', 'revoked', { used: 0, order: '#1569849', reason: 'cancelled' }, 500),
  ]

  it('merges both sides oldest first, drops the noise and the claim', () => {
    const t = buildTimeline(shop, lister, { placedDetail: 'Devesh · ₹2,299', cancelDetail: 'Reason: customer', cardExpires: '2026-12-06' })
    expect(t.map(x => x.title)).toEqual([
      'Order placed', 'A ₹2,299.00 INR payment is pending on Cash On Delivery.', 'Gift card ••ahc8 created', 'Email sent',
      'Refunded 2 items.', 'Order cancelled', 'Card turned off',
    ])
    expect(t[0]).toMatchObject({ who: 'GoKwik', detail: 'Devesh · ₹2,299', kind: 'order' })
    expect(t[2]).toMatchObject({ who: 'Lister · instant', detail: '₹500 · valid till 06 Dec 2026', kind: 'card' })
    expect(t[3].who).toBe('Shopify')
    expect(t[5]).toMatchObject({ who: 'Codify · Order Cancel', detail: 'Reason: customer', kind: 'cancel' })
    expect(t[6].detail).toContain('Order cancelled · ₹0 used')
    expect(JSON.stringify(t)).not.toMatch(/@|example\.com/)
  })

  it('shows failed / skipped with the reason; strips tags, emails and phones', () => {
    const t = buildTimeline([], [le('2026-10-08T00:00:00Z', 'skipped', { reason: 'below-min-order' }), le('2026-10-08T00:00:01Z', 'failed', { reason: 'refused', error: 'bad' })])
    expect(t.map(x => [x.title, x.detail])).toEqual([['Card skipped', 'below min order'], ['Card not made', 'refused · bad']])
    expect(cleanMessage('Sent to Asha (asha@x.in) on +91 98765 43210 &amp; <b>done</b>.')).toBe('Sent to Asha on & done.')
    expect(cleanMessage('Received new order <a href="u">#1569849</a>.')).toBe('Received new order #1569849.')
  })

  it('journey times come from the Lister events', () => {
    expect(journeyTimes(lister)).toEqual({ delivered: '2026-10-07T17:11:31Z', emailed: '2026-10-07T17:11:35Z', redeemed: null, off: '2026-10-07T17:29:01Z' })
    expect(journeyTimes([])).toEqual({ delivered: null, emailed: null, redeemed: null, off: null })
  })
})
