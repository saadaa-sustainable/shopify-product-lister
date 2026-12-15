import { syncRoundels90 } from '../roundels90'
import type { ShopifyClient } from '../shopify-client'
jest.mock('../shopify-client', () => ({ retryShopify5xx: (fn: () => unknown) => fn() }))

const image = (n: number) => 'https://cdn.shopify.com/s/files/' + n + '.jpg?v=1'
const ranks = { raw: { '1': [5, 1], '2': [5, 3], '3': [11, 2], '4': [-1, 1], '5': [999, 1] } as Record<string,[number,number]>, eligible: new Set(['1','2','3','4']) }
function fixture(fail = false, current: string | null = null, alternate = false) {
  const graphql = jest.fn(async (q: string, v: { handle: string; c: string }) => {
    if (q.includes('mutation')) return { metafieldsSet: { userErrors: [] } }
    if (q.includes('myshopifyDomain')) return { shop: { id: 's', myshopifyDomain: 'saadaa-design.myshopify.com', metafield: current ? { value: current, compareDigest: "prior" } : null } }
    if (v.handle === 'shop-all-men-2' && !alternate) return { collectionByHandle: null }
    if (fail && v.handle === 'men' && v.c) return { collectionByHandle: null }
    const nodes = (v.c ? [2,4,5] : [1,3,6,7,8]).map(n => ({
      id: 'gid://shopify/Product/' + n, title: 'Men Blue Shirt', color: { value: 'Blue' },
      category: n <= 2 ? null : { value: 'Unisex Oversized T-shirt' },
      tags: n === 6 ? ['ab-hide'] : n > 2 ? [] : ['Women Topwear','Men Bottomwear'],
      onlineStoreUrl: n === 7 ? null : 'url', status: n === 8 ? 'DRAFT' : 'ACTIVE',
      images: { nodes: [{ url: image(n) }] },
    }))
    return { collectionByHandle: { products: { nodes, pageInfo: { hasNextPage: !v.c, endCursor: 'next' } } } }
  })
  return { graphql, client: { graphql } as unknown as ShopifyClient }
}
test('both complete collections, raw sums, stock ties, gender tags and original gallery URLs', async () => {
  const { client, graphql } = fixture()
  await syncRoundels90(client, ranks)
  const writes = graphql.mock.calls.filter(([q]) => q.includes('mutation'))
  expect(writes).toHaveLength(1)
  const shirt = { slug: 'shirt', label: 'Shirt', image: image(2), group: 'top' }
  const tee = { slug: 'unisex-oversized-t-shirt', label: 'Unisex Oversized T-shirt', image: image(3), group: '' }
  expect(writes[0][1]).toEqual({ m: { ownerId: 's', namespace: 'custom', key: 'roundels90', type: 'json', compareDigest: null,
    value: JSON.stringify({ women: [shirt,tee], men: [{ ...shirt, group: 'bottom' },tee] }) } })
})
test('missing second page preserves previous snapshot', async () => {
  const { client, graphql } = fixture(true)
  await expect(syncRoundels90(client, ranks)).rejects.toThrow()
  expect(graphql.mock.calls.some(([q]) => q.includes('mutation'))).toBe(false)
})

test('drops singles, skips unchanged JSON and protects create-only writes', async () => {
  const single = { ...ranks, eligible: new Set(['1', '2', '3']) }
  const shirt = { slug: 'shirt', label: 'Shirt', image: image(2), group: 'top' }
  const current = JSON.stringify({ women: [shirt], men: [{ ...shirt, group: 'bottom' }] })
  const { client, graphql } = fixture(false, current)
  await expect(syncRoundels90(client, single)).resolves.toMatchObject({ written: false, women: 1, men: 1 })
  await expect(syncRoundels90(client, single, true)).rejects.toThrow('already exists')
  expect(graphql.mock.calls.some(([q]) => q.includes('mutation'))).toBe(false)
  await syncRoundels90(client, ranks)
  expect(graphql.mock.calls.find(([q]) => q.includes('mutation'))?.[1]).toMatchObject({ m: { compareDigest: 'prior' } })
})

test('includes alternate men when available and rejects subsequent source loss', async () => {
  const { client, graphql } = fixture(false, null, true)
  await expect(syncRoundels90(client, ranks)).resolves.toMatchObject({ men2: 2 })
  const input = graphql.mock.calls.find(([q]) => q.includes('mutation'))?.[1] as unknown as { m: { value: string } }
  const snapshot = JSON.parse(input.m.value)
  expect(snapshot.men2).toEqual(snapshot.men)
  const missing = fixture(false, input.m.value)
  await expect(syncRoundels90(missing.client, ranks)).rejects.toThrow('shop-all-men-2 missing')
  expect(missing.graphql.mock.calls.some(([q]) => q.includes('mutation'))).toBe(false)
})
