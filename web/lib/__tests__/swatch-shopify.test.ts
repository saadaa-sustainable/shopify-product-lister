import { readSwatchCatalogue } from '../swatch-shopify'
import { ShopifyClient, clientFromEnv } from '../shopify-client'

jest.mock('server-only', () => ({}), { virtual: true })
jest.mock('../shopify-client', () => ({ ShopifyClient: jest.fn(), clientFromEnv: jest.fn() }))

const canonical = 'gid://shopify/Product/100'
const clone = 'gid://shopify/Product/101'
const online = 'gid://shopify/Publication/1'
const pageInfo = { hasNextPage: false, endCursor: null }
const variant = { id: 'gid://shopify/ProductVariant/1', selectedOptions: [{ name: 'Size', value: 'M' }], availableForSale: true }
const originalEnv = process.env
const originalFetch = global.fetch

afterEach(() => {
  process.env = originalEnv
  global.fetch = originalFetch
  jest.resetAllMocks()
})

it('uses the newer Admin API only for stock on a published A/B clone', async () => {
  process.env = {
    ...originalEnv, SHOPIFY_STORE: 'saadaa-design.myshopify.com',
    SHOPIFY_ACCESS_TOKEN: 'fake-admin', SHOPIFY_STOREFRONT_TOKEN: 'fake-storefront', SHOPIFY_API_VERSION: '2025-04',
  }
  const products = [canonical, clone].map((id, i) => ({
    id, handle: i ? 'pants-2' : 'pants', title: 'Pants',
    onlineStoreUrl: i ? 'https://saadaa.in/products/pants-2' : 'https://saadaa.in/products/pants',
    templateSuffix: 'pdp-v2', options: [{ name: 'Size' }], tags: i ? ['ab-hide'] : [],
    variants: { nodes: [] }, swatches: { type: 'list.product_reference', value: JSON.stringify([canonical, clone]), compareDigest: 'digest' },
  }))
  const catalogue = jest.fn()
    .mockResolvedValueOnce({ products: { pageInfo, nodes: products } })
    .mockResolvedValueOnce({ productsCount: { count: 2, precision: 'EXACT' } })
  jest.mocked(clientFromEnv).mockReturnValue({ graphql: catalogue } as unknown as ShopifyClient)
  const cloneRead = jest.fn().mockResolvedValue({ nodes: [{
    id: clone, handle: 'pants-2', publishedOnPublication: true,
    variants: { pageInfo, nodes: [{ ...variant, sellableOnlineQuantity: 4, publishedOnPublication: true }, {
      ...variant, id: 'gid://shopify/ProductVariant/2', sellableOnlineQuantity: 100, publishedOnPublication: false,
    }] },
  }] })
  jest.mocked(ShopifyClient).mockImplementation(() => ({
    getAllPublications: jest.fn().mockResolvedValue([{ id: online, name: 'Online Store' }]),
    graphql: cloneRead,
  }) as unknown as ShopifyClient)
  global.fetch = jest.fn().mockResolvedValue(new Response(JSON.stringify({ data: { nodes: [{
    id: canonical, handle: 'pants', variants: { pageInfo, nodes: [{ ...variant, quantityAvailable: 7 }] },
  }, null] } }), { status: 200 }))
  const { stock } = await readSwatchCatalogue()
  expect(clientFromEnv).toHaveBeenCalledTimes(1)
  expect(ShopifyClient).toHaveBeenCalledWith('saadaa-design.myshopify.com', 'fake-admin', '2026-10')
  expect(cloneRead).toHaveBeenCalledWith(expect.stringContaining('publishedOnPublication'), { ids: [clone], online })
  expect(stock.get(canonical)).toEqual({ sizes: 1, inStock: 1, units: 7 })
  expect(stock.get(clone)).toEqual({ sizes: 1, inStock: 1, units: 4 })
})
