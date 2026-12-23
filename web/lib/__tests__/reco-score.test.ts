import { buildRecoPlan, writeRecoPlan } from '../reco-score'
import type { ShopifyClient } from '../shopify-client'

jest.mock('../change-log', () => ({}))
jest.mock('../shopify-client', () => ({ retryShopify5xx: (fn: () => unknown) => fn() }))

const id = (n: number) => 'gid://shopify/Product/' + n
const page = (nodes: unknown[], endCursor: string | null = null) => ({ nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } })
const product = (n: number, tag: string, stock: number[], type = 'Shirt') => ({
  id: id(n), title: 'Women ' + type, tags: [tag], handle: String(n), productType: type,
  onlineStoreUrl: 'url', variants: page(stock.map(inventoryQuantity => ({ inventoryQuantity }))),
})
function fixture(current?: string, units?: number[]) {
  const items = [product(1, 'SDAB', [1]), product(2, 'SDAC', [0]), product(3, 'SDAC', [1, -9]),
    product(4, 'SDAD', [89, 1, 0, 0, 0]), product(5, 'SDAE', [4], 'Pant'), product(6, 'SDAE', [7], 'Pant'),
    product(7, 'SDAF', [2], 'Set'), product(8, 'SDAG', [8], 'Pant'), product(9, 'SDAH', [0]),
    product(10, 'SDAI', [100], 'Pant'), product(11, 'SDAJ', [1], 'Shirt')]
  items[6].variants.pageInfo = { hasNextPage: true, endCursor: 'next' }
  const graphql = jest.fn(async (q: string, v: Record<string, unknown> = {}): Promise<unknown> => {
    if (q.includes('shopifyqlQuery')) {
      const sales = String(v.q).includes('UNTIL today') ? [77] : units ?? [0, 100, 1, 99, 8, 8, -3, 16, 200, 15, 99]
      return { shop: { ianaTimezone: 'Asia/Kolkata' }, shopifyqlQuery: { tableData: {
        rows: sales.map((net_items_sold, i) => ({ product_id: String(i + 1), net_items_sold })),
      } } }
    }
    if (q.includes('status:active')) return { products: page(items) }
    if (q.includes('variants(first:150)')) return { nodes: [items[6]] }
    if (q.includes('node(id:')) return { node: { variants: page([{ inventoryQuantity: 5 }]) } }
    if (q.includes('collections(')) return { collections: page([{ id: 'c', templateSuffix: 'new-collection-template' }]) }
    if (q.includes('collectionByHandle')) return { collectionByHandle: {
      products: page([items[0]]), metafield: { value: JSON.stringify([id(7), id(4), id(2)]) },
    } }
    if (q.includes('nodes(ids:')) return { nodes: [] }
    if (q.includes('shop')) return { shop: { id: 'gid://shopify/Shop/1', metafield: current ? { value: current } : null } }
    if (q.includes('metafieldsSet')) return { metafieldsSet: { userErrors: [] } }
    throw Error(q)
  })
  return { graphql, client: { graphql } as unknown as ShopifyClient }
}

afterEach(() => { jest.useRealTimers() })

test('complete IST days, all active IDs, legacy scores and membership', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-14T18:30:00Z'))
  const { client, graphql } = fixture()
  const { rank90, scores, plan, roundelRanks } = await buildRecoPlan(client)
  expect(graphql.mock.calls.some(([, v]) => String(v?.q).includes('SINCE 2026-09-16 UNTIL 2026-12-14'))).toBe(true)
  expect(Object.keys(rank90)).toHaveLength(11)
  expect(rank90).toMatchObject({ '3': [5000000, 10000000, 0], '7': [-15000000, 70000000, 2], '2': [500000000, 0, 0], '4': [495000000, 900000000, 0] })
  expect(roundelRanks.eligible.has("4")).toBe(false) // exactly 40%
  expect(roundelRanks.eligible.has("3")).toBe(true)
  expect(roundelRanks.eligible.has("7")).toBe(true) // stock on next page
  expect(plan[0].stats?.[0].sold90).toBe(101)
  expect(scores.has(id(7))).toBe(false)
  expect(scores.get(id(1))).toBe(1000077)
  expect(plan[0].more).toEqual([id(3), id(4), id(11)])
  expect(plan[0].pair).toEqual([id(6), id(8), id(10)])
  expect([...plan[0].fbt].sort()).toEqual([id(2), id(4), id(7)])
})

test('shop JSON isolated from other writes, unchanged snapshot skipped', async () => {
  const rank90: Record<string, [number, number, number]> = { '123': [0, 4, 2] }
  for (const current of [undefined, JSON.stringify(rank90)]) {
    const { client, graphql } = fixture(current)
    await writeRecoPlan(client, [], new Map(), new Map(), rank90)
    const writes = graphql.mock.calls.filter(([q]) => q.includes('metafieldsSet'))
    expect(writes).toHaveLength(current ? 0 : 1)
    if (!current) expect(writes[0][1]?.m).toEqual([{ ownerId: 'gid://shopify/Shop/1', namespace: 'custom',
      key: 'rank90', type: 'json', value: JSON.stringify(rank90) }])
  }
})

test('scales signed sales independently to four decimals and defaults missing IDs to zero', async () => {
  const { rank90 } = await buildRecoPlan(fixture(undefined, [-3, 1]).client)
  expect(rank90['1']).toEqual([-1e9, 1e7, 2])
  expect(rank90['2']).toEqual([333333333.3333, 0, 0])
  expect(rank90['10']).toEqual([0, 1e9, 2])
  const zero = await buildRecoPlan(fixture(undefined, [0]).client)
  expect(Object.values(zero.rank90).every(([units]) => units === 0)).toBe(true)
})

test('rejects empty sales results before writing', async () => {
  const { client, graphql } = fixture(undefined, [])
  await expect(buildRecoPlan(client)).rejects.toThrow('Incomplete rank90')
  expect(graphql.mock.calls.every(([q]) => !q.includes('mutation'))).toBe(true)
})

test('a colour with every size in stock is the style card, ahead of a better seller with broken sizes', async () => {
  // SDAE: product 5 has 1 of 3 sizes and sells most, product 6 has all sizes
  const { client, graphql } = fixture()
  const real = graphql.getMockImplementation()!
  graphql.mockImplementation(async (q, v) => {
    const d = await real(q, v) as { products?: { nodes: { id: string; variants: unknown }[] } }
    if (q.includes('status:active')) for (const p of d.products!.nodes) if (p.id === id(5)) p.variants = page([4, 0, 0].map(inventoryQuantity => ({ inventoryQuantity })))
    return d
  })
  const { rank90, plan } = await buildRecoPlan(client)
  expect([rank90['5'][2], rank90['6'][2]]).toEqual([0, 2])
  expect(plan[0].pair![0]).toBe(id(6))
})
