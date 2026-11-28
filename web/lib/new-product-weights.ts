import type { ShopifyClient } from '@/lib/shopify-client'

const GRAMS_PER_UNIT = {
  GRAMS: 1,
  KILOGRAMS: 1000,
  OUNCES: 28.349523125,
  POUNDS: 453.59237,
}
const BATCH_SIZE = 100

type Weight = { value: number; unit: keyof typeof GRAMS_PER_UNIT }
type Measurement = { weight: Weight | null }
type Variant = { id: string; inventoryItem: { requiresShipping: boolean; measurement: Measurement | null } }
type VariantUpdate = { id: string; inventoryItem: { measurement: { weight: { unit: 'GRAMS'; value: number } } } }
type DraftResult = {
  product: {
    id: string
    status: string
    variants: { nodes: Variant[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }
  } | null
}
type UpdateResult = {
  productVariantsBulkUpdate: {
    productVariants: { id: string; inventoryItem: { measurement: Measurement | null } }[] | null
    userErrors: { message: string }[]
  }
}

/** Normalize the stored weights on a newly duplicated draft. Pass only Shopify's returned draft ID. */
export async function normalizeNewProductWeights(client: Pick<ShopifyClient, 'graphql'>, productId: string): Promise<void> {
  const updates: VariantUpdate[] = []
  let after: string | null = null
  for (;;) {
    const draft: DraftResult = await client.graphql<DraftResult>(`
      query NewProductWeights($id: ID!, $after: String) {
        product(id: $id) {
          id status
          variants(first: ${BATCH_SIZE}, after: $after) {
            nodes { id inventoryItem { requiresShipping measurement { weight { value unit } } } }
            pageInfo { hasNextPage endCursor }
          }
        }
      }`, { id: productId, after })
    const product = draft.product
    if (!product || product.id !== productId || product.status !== 'DRAFT') {
      throw new Error('Weight normalization requires the newly created draft.')
    }

    for (const variant of product.variants.nodes) {
      const weight = variant.inventoryItem.measurement?.weight
      if (!variant.inventoryItem.requiresShipping || !weight || weight.unit === 'GRAMS') continue
      const value = weight.value * GRAMS_PER_UNIT[weight.unit]
      if (!Number.isFinite(value) || value < 0) throw new Error('The draft contains an invalid shipping weight.')
      updates.push({ id: variant.id, inventoryItem: { measurement: { weight: { unit: 'GRAMS', value } } } })
    }

    if (!product.variants.pageInfo.hasNextPage) break
    const endCursor = product.variants.pageInfo.endCursor
    if (!endCursor || endCursor === after) throw new Error('Could not read all draft variants.')
    after = endCursor
  }

  for (let i = 0; i < updates.length; i += BATCH_SIZE) {
    const batch = updates.slice(i, i + BATCH_SIZE)
    const { productVariantsBulkUpdate: result } = await client.graphql<UpdateResult>(`
      mutation NormalizeNewProductWeights($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
        productVariantsBulkUpdate(productId: $productId, variants: $variants, allowPartialUpdates: false) {
          productVariants { id inventoryItem { measurement { weight { value unit } } } }
          userErrors { field message }
        }
      }`, { productId, variants: batch })
    if (result.userErrors.length) throw new Error(result.userErrors.map(e => e.message).join(', '))

    const saved = new Map(result.productVariants?.map(v => [v.id, v.inventoryItem.measurement?.weight]))
    for (const variant of batch) {
      const weight = saved.get(variant.id)
      const expected = variant.inventoryItem.measurement.weight.value
      if (weight?.unit !== 'GRAMS' || !Number.isFinite(weight.value) || Math.abs(weight.value - expected) > 1e-9) {
        throw new Error('Shopify saved weights did not match the expected grams.')
      }
    }
  }
}
