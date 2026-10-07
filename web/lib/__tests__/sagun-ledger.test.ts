/** runSagunGiftCards + the gift_card_issues ledger: claim → giftCardCreate → mark, and the kill switch. */
import { runSagunGiftCards, SAGUN_PRODUCT_ID, type SagunOrder } from '../sagun-gift-cards'
import * as listerDb from '../lister-db'
import type { ShopifyClient } from '../shopify-client'

jest.mock('../lister-db', () => ({ claimGiftCard: jest.fn(), updateGiftCardIssue: jest.fn(async () => true) }))
jest.mock('../change-log', () => ({ logChange: jest.fn(async () => {}) }))

const claim = listerDb.claimGiftCard as jest.Mock
const update = listerDb.updateGiftCardIssue as jest.Mock

const order = (n: number): SagunOrder => ({
  id: `gid://shopify/Order/${n}`, name: `#${n}`, tags: ['Delivered'], cancelledAt: null, displayFinancialStatus: 'PAID',
  customer: { id: 'gid://shopify/Customer/9' }, fulfillments: [{ displayStatus: 'DELIVERED' }],
  lineItems: { nodes: [{ title: 'Saadaa Sagun - ₹500.00', product: { id: SAGUN_PRODUCT_ID } }] }, metafield: null,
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
const ok = (n: number) => ({ giftCardCreate: { giftCard: { id: `gid://shopify/GiftCard/${n}` }, userErrors: [] } })
const creates = (g: jest.Mock) => g.mock.calls.filter(([q]) => String(q).includes('giftCardCreate')).length
const run = (client: ShopifyClient) => runSagunGiftCards(client, { dry: false, actor: { name: 'Nightly job', role: 'system' }, runId: 'r1', now: new Date('2026-10-08T00:00:00Z') })

beforeEach(() => { claim.mockReset(); update.mockClear() })

it('claims, creates, then marks the row issued (and notified)', async () => {
  claim.mockResolvedValue('claimed')
  const { client } = shop([order(1)], ok)
  const s = await run(client)
  expect(s.issued.map(r => r.giftCardId)).toEqual(['gid://shopify/GiftCard/1'])
  expect(claim).toHaveBeenCalledWith(expect.objectContaining({ program: 'saadaa_sagun', order_gid: 'gid://shopify/Order/1', order_name: '#1', amount: 500, run_id: 'r1' }))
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
