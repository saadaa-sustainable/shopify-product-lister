/** runSagunGiftCards + the gift_card_orders ledger: claim → giftCardCreate → mark, the kill switch and the program status. */
import { runSagunGiftCards, SAGUN_PRODUCT_ID, type SagunOrder } from '../sagun-gift-cards'
import * as listerDb from '../lister-db'
import type { ShopifyClient } from '../shopify-client'

jest.mock('../lister-db', () => ({
  claimGiftCard: jest.fn(), updateGiftCardOrder: jest.fn(async () => 'row1'), listerDbEnabled: jest.fn(() => false), getProgram: jest.fn(),
  listPrograms: jest.fn(async () => null), upsertGiftCards: jest.fn(async () => new Map([['gid://shopify/GiftCard/1', 'c1']])), logGiftCardEvent: jest.fn(async () => {}),
}))
jest.mock('../change-log', () => ({ logChange: jest.fn(async () => {}) }))

const claim = listerDb.claimGiftCard as jest.Mock
const update = listerDb.updateGiftCardOrder as jest.Mock
const dbOn = listerDb.listerDbEnabled as jest.Mock
const getProgram = listerDb.getProgram as jest.Mock
const events = listerDb.logGiftCardEvent as jest.Mock

const order = (n: number): SagunOrder => ({
  id: `gid://shopify/Order/${n}`, name: `#${n}`, tags: ['Delivered'], cancelledAt: null, displayFinancialStatus: 'PAID',
  customer: { id: 'gid://shopify/Customer/9' }, fulfillments: [{ displayStatus: 'DELIVERED' }],
  lineItems: { nodes: [{ title: 'Men Grey Cotton Pant', product: { id: 'gid://shopify/Product/2' }, originalUnitPriceSet: { shopMoney: { amount: '1599.0' } }, currentQuantity: 1 }, { title: 'Saadaa Sagun - ₹500.00', product: { id: SAGUN_PRODUCT_ID } }] }, metafield: null,
})

/** Fake Admin API: the issue search returns `orders`, the revoke search nothing; `create` answers giftCardCreate. */
function shop(orders: SagunOrder[], create: (n: number) => unknown) {
  let searches = 0, creates = 0
  const graphql = jest.fn(async (q: string) => {
    if (q.includes('orders(')) return { orders: { pageInfo: { hasNextPage: false, endCursor: '' }, nodes: searches++ ? [] : orders } }
    if (q.includes('giftCardCreate')) return create(++creates)
    if (q.includes('tagsAdd')) return { tagsAdd: { userErrors: [] }, metafieldsSet: { userErrors: [] } }
    if (q.includes('giftCardSendNotificationToCustomer')) return { giftCardSendNotificationToCustomer: { userErrors: [] } }
    throw new Error(`unexpected query ${q.slice(0, 40)}`)
  })
  return { client: { graphql } as unknown as ShopifyClient, graphql }
}
const ok = (n: number) => ({ giftCardCreate: { giftCard: {
  id: `gid://shopify/GiftCard/${n}`, lastCharacters: 'ab1' + n, initialValue: { amount: '500.0' }, balance: { amount: '500.0' }, expiresOn: '2026-12-07',
  enabled: true, deactivatedAt: null, createdAt: '2026-10-08T00:00:00Z', customer: { id: 'gid://shopify/Customer/9' }, note: 'Saadaa Sagun ₹500 for order #1',
}, userErrors: [] } })
const creates = (g: jest.Mock) => g.mock.calls.filter(([q]) => String(q).includes('giftCardCreate')).length
const run = (client: ShopifyClient) => runSagunGiftCards(client, { dry: false, actor: { name: 'Nightly job', role: 'system' }, runId: 'r1', now: new Date('2026-10-08T00:00:00Z') })

beforeEach(() => { claim.mockReset(); update.mockClear(); events.mockClear(); dbOn.mockReturnValue(false); getProgram.mockReset() })

it('claims, creates, then marks the row issued (and notified)', async () => {
  claim.mockResolvedValue('claimed')
  const { client } = shop([order(1)], ok)
  const s = await run(client)
  expect(s.issued.map(r => r.giftCardId)).toEqual(['gid://shopify/GiftCard/1'])
  expect(claim).toHaveBeenCalledWith(expect.objectContaining({ program: 'saadaa_sagun', order_gid: 'gid://shopify/Order/1', order_name: '#1', amount: 500, run_id: 'r1' }), 'nightly')
  expect(update).toHaveBeenCalledWith('saadaa_sagun', 'gid://shopify/Order/1', expect.objectContaining({ status: 'issued', gift_card_gid: 'gid://shopify/GiftCard/1' }))
  expect(update).toHaveBeenCalledWith('saadaa_sagun', 'gid://shopify/Order/1', { notified: true })
})

it('skips an order another run already claimed', async () => {
  claim.mockResolvedValueOnce('taken').mockResolvedValueOnce('claimed')
  const { client, graphql } = shop([order(1), order(2)], ok)
  const s = await run(client)
  expect(s.alreadyClaimed).toEqual(['#1'])
  expect(s.issued.map(r => r.order)).toEqual(['#2'])
  expect(creates(graphql)).toBe(1)
})

it('a ledger error stops issuing for the night', async () => {
  claim.mockResolvedValue('error')
  const { client, graphql } = shop([order(1), order(2)], ok)
  const s = await run(client)
  expect(creates(graphql)).toBe(0)
  expect(s.issued).toEqual([])
  expect(s.ok).toBe(false)
  expect(claim).toHaveBeenCalledTimes(1)
})

it('DB off: issues as before, no ledger writes', async () => {
  claim.mockResolvedValue('off')
  const { client } = shop([order(1)], ok)
  const s = await run(client)
  expect(s.issued).toHaveLength(1)
  expect(update).not.toHaveBeenCalled()
})

it('Shopify refusal → failed (retried next night); lost reply → stays issuing', async () => {
  claim.mockResolvedValue('claimed')
  const { client } = shop([order(1), order(2)], n => {
    if (n === 1) return { giftCardCreate: { giftCard: null, userErrors: [{ message: 'Customer is invalid' }] } }
    throw new Error('socket hang up')
  })
  const s = await run(client)
  expect(update).toHaveBeenCalledTimes(1)
  expect(update).toHaveBeenCalledWith('saadaa_sagun', 'gid://shopify/Order/1', { status: 'failed' })
  expect(s.errors[1]).toMatch(/#2: .*socket hang up.*check Shopify/)
})

const program = (status: string) => ({
  id: 'p1', slug: 'saadaa_sagun', name: 'Saadaa Sagun', status, card_value: 500, validity_days: 60, trigger_type: 'product_in_order',
  min_order_value: 1499, trigger_product_gids: [SAGUN_PRODUCT_ID], send_after: 'delivered', combine_with_offers: false,
  notify_customer: true, note_prefix: 'Saadaa Sagun', design: {}, currency: 'INR', created_by: null, created_at: '', updated_at: '',
})

it('a program that is not live holds the cards (no claim, no create) and logs the skip', async () => {
  dbOn.mockReturnValue(true)
  getProgram.mockResolvedValue(program('draft'))
  const { client, graphql } = shop([order(1)], ok)
  const s = await run(client)
  expect(s.held).toEqual(['#1'])
  expect(s.issued).toEqual([])
  expect(claim).not.toHaveBeenCalled()
  expect(creates(graphql)).toBe(0)
  expect(events).toHaveBeenCalledWith(expect.objectContaining({ event: 'skipped', program_id: 'p1', meta: expect.objectContaining({ reason: 'program-draft' }) }))
})

it('a live program issues with its row: program_id on the claim, issued event with the card id', async () => {
  dbOn.mockReturnValue(true)
  getProgram.mockResolvedValue(program('live'))
  claim.mockResolvedValue('claimed')
  const { client } = shop([order(1)], ok)
  const s = await run(client)
  expect(s.ok).toBe(true)
  expect(claim).toHaveBeenCalledWith(expect.objectContaining({ program_id: 'p1' }), 'nightly')
  expect(update).toHaveBeenCalledWith('saadaa_sagun', 'gid://shopify/Order/1', expect.objectContaining({ status: 'issued', gift_card_id: 'c1' }))
  expect(events).toHaveBeenCalledWith(expect.objectContaining({ event: 'issued', gift_card_id: 'c1', gift_card_order_id: 'row1' }))
})

it('DB on but the program unreadable: nothing issued, reported', async () => {
  dbOn.mockReturnValue(true)
  getProgram.mockResolvedValue(null)
  const { client, graphql } = shop([order(1)], ok)
  const s = await run(client)
  expect(creates(graphql)).toBe(0)
  expect(s.ok).toBe(false)
})
