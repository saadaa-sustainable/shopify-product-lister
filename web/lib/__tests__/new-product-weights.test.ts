import { createAbCopy } from '@/lib/ab-copy'
import { normalizeNewProductWeights } from '@/lib/new-product-weights'
import type { ShopifyClient } from '@/lib/shopify-client'

const productId = 'gid://shopify/Product/123'
const draft = (variants: unknown[], endCursor: string | null = null, status = 'DRAFT') => ({
  product: { id: productId, status, variants: { nodes: variants, pageInfo: { hasNextPage: endCursor !== null, endCursor } } },
})
const variant = (id: string, unit: string, value: number, requiresShipping = true) => ({
  id, inventoryItem: { requiresShipping, measurement: { weight: { unit, value } } },
})
const saved = (variants: unknown[] | null, userErrors: unknown[] = []) => ({
  productVariantsBulkUpdate: { productVariants: variants, userErrors },
})

function clientWith(...responses: unknown[]) {
  const graphql = jest.fn()
  for (const response of responses) graphql.mockResolvedValueOnce(response)
  return { graphql, client: { graphql } as Pick<ShopifyClient, 'graphql'> }
}

it('converts weights from every page and writes only their equivalent gram weights', async () => {
  const { graphql, client } = clientWith(
    draft([variant('first', 'KILOGRAMS', 0.234), variant('skip', 'GRAMS', 55)], 'next'),
    draft([variant('second', 'POUNDS', 1), variant('nonphysical', 'KILOGRAMS', 0, false)]),
    saved([variant('first', 'GRAMS', 234), variant('second', 'GRAMS', 453.59237)]),
  )

  await normalizeNewProductWeights(client, productId)

  expect(graphql).toHaveBeenCalledTimes(3)
  expect(graphql.mock.calls[1][1]).toEqual({ id: productId, after: 'next' })
  expect(graphql.mock.calls[2][1]).toEqual({
    productId,
    variants: [
      { id: 'first', inventoryItem: { measurement: { weight: { unit: 'GRAMS', value: 234 } } } },
      { id: 'second', inventoryItem: { measurement: { weight: { unit: 'GRAMS', value: 453.59237 } } } },
    ],
  })
})

it('leaves variants without a stored measurement and variants already in grams alone', async () => {
  const { graphql, client } = clientWith(draft([
    variant('first', 'GRAMS', 234),
    { id: 'second', inventoryItem: { requiresShipping: true, measurement: { weight: null } } },
  ]))

  await normalizeNewProductWeights(client, productId)

  expect(graphql).toHaveBeenCalledTimes(1)
})

it('refuses to normalize a product outside draft status', async () => {
  const { graphql, client } = clientWith(draft([variant('first', 'KILOGRAMS', 0.234)], null, 'ACTIVE'))
  await expect(normalizeNewProductWeights(client, productId)).rejects.toThrow('draft')
  expect(graphql).toHaveBeenCalledTimes(1)
})

it('surfaces Shopify write errors and detects a mismatched persisted weight', async () => {
  const current = draft([variant('first', 'KILOGRAMS', 0.234)])
  const rejected = clientWith(current, saved(null, [{ message: 'invalid weight' }]))
  await expect(normalizeNewProductWeights(rejected.client, productId)).rejects.toThrow('invalid weight')

  const wrong = clientWith(current, saved([variant('first', 'GRAMS', 0.234)]))
  await expect(normalizeNewProductWeights(wrong.client, productId)).rejects.toThrow('did not match')
})

it('leaves an A/B copy in draft if its weights cannot be verified', async () => {
  const { graphql, client } = clientWith(
    { product: { title: 'Example', handle: 'example', tags: [], variants: { nodes: [] } } },
    { productByHandle: null },
    { productDuplicate: { newProduct: { id: productId }, userErrors: [] } },
    { productUpdate: { product: { handle: 'example-2' }, userErrors: [] } },
    draft([variant('first', 'KILOGRAMS', 0.234)]),
    saved(null, [{ message: 'invalid weight' }]),
  )

  const result = await createAbCopy(client as ShopifyClient, 'gid://shopify/Product/122')

  expect(result).toMatchObject({ ok: false, copyId: productId })
  expect(result.errors[0]).toContain('copy left as draft')
  expect(graphql.mock.calls.map(([query]) => query).join(' ')).not.toMatch(/AbPublish|AbActivate/)
})
