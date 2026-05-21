import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

interface RequestBody {
  productIds: string[]
  colorName: string
  colorValue: string
  skus: Record<string, string>  // size → SKU
}

export async function POST(req: NextRequest) {
  const body: RequestBody = await req.json()
  const { productIds, colorName, colorValue, skus } = body

  if (!productIds?.length) {
    return NextResponse.json({ error: 'No products provided' }, { status: 400 })
  }
  if (!colorName?.trim()) {
    return NextResponse.json({ error: 'Color name is required' }, { status: 400 })
  }
  if (!colorValue?.trim()) {
    return NextResponse.json({ error: 'Color value is required' }, { status: 400 })
  }
  if (!skus || !Object.keys(skus).length) {
    return NextResponse.json({ error: 'SKU map is required' }, { status: 400 })
  }

  const encoder = new TextEncoder()

  function send(controller: ReadableStreamDefaultController, event: string, data: unknown) {
    controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
  }

  const stream = new ReadableStream({
    async start(controller) {
      try {
        const client = clientFromEnv()
        const total = productIds.length
        let success = 0
        let failed = 0
        const errors: string[] = []

        const getVariantsQuery = `
          query GetProductVariants($id: ID!) {
            product(id: $id) {
              title
              variants(first: 100) {
                edges {
                  node {
                    id
                    sku
                    selectedOptions { name value }
                  }
                }
              }
            }
          }
        `

        const setMetafieldsMutation = `
          mutation SetColorMetafields($metafields: [MetafieldsSetInput!]!) {
            metafieldsSet(metafields: $metafields) {
              metafields { namespace key }
              userErrors { field message }
            }
          }
        `

        const bulkVariantUpdateMutation = `
          mutation BulkUpdateVariantSkus($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
            productVariantsBulkUpdate(productId: $productId, variants: $variants) {
              productVariants { id inventoryItem { sku } }
              userErrors { field message }
            }
          }
        `

        type VariantsResult = {
          product: {
            title: string
            variants: {
              edges: {
                node: {
                  id: string
                  sku: string
                  selectedOptions: { name: string; value: string }[]
                }
              }[]
            }
          } | null
        }

        type MetafieldsResult = {
          metafieldsSet: {
            metafields: { namespace: string; key: string }[] | null
            userErrors: { field: string[] | null; message: string }[]
          }
        }

        type BulkVariantResult = {
          productVariantsBulkUpdate: {
            productVariants: { id: string; inventoryItem: { sku: string } }[] | null
            userErrors: { field: string; message: string }[]
          }
        }

        for (let i = 0; i < productIds.length; i++) {
          const gid = productIds[i]

          try {
            send(controller, 'progress', {
              current: i + 1, total, phase: 1,
              message: 'Fetching variants…', productName: 'Loading…',
            })

            const variantsData = await client.graphql<VariantsResult>(getVariantsQuery, { id: gid })
            if (!variantsData.product) {
              errors.push(`Product ${gid} not found`)
              failed++
              continue
            }

            const productTitle = variantsData.product.title
            const variantEdges = variantsData.product.variants.edges

            send(controller, 'progress', {
              current: i + 1, total, phase: 2,
              message: 'Setting color metafields…', productName: productTitle,
            })

            const metafields = [
              {
                ownerId: gid,
                namespace: 'custom',
                key: 'product_variant_name',
                type: 'single_line_text_field',
                value: colorName.trim(),
              },
              {
                ownerId: gid,
                namespace: 'custom',
                key: 'product_variant_value',
                type: 'single_line_text_field',
                value: colorValue.trim(),
              },
            ]

            const metaResult = await client.graphql<MetafieldsResult>(setMetafieldsMutation, { metafields })
            if (metaResult.metafieldsSet.userErrors.length > 0) {
              errors.push(`Metafields ${productTitle}: ${metaResult.metafieldsSet.userErrors.map(e => e.message).join(', ')}`)
            }

            send(controller, 'progress', {
              current: i + 1, total, phase: 3,
              message: 'Updating SKUs…', productName: productTitle,
            })

            const variantsToUpdate = variantEdges
              .map(edge => {
                const sizeOption = edge.node.selectedOptions.find(o => o.name.toLowerCase() === 'size') ?? edge.node.selectedOptions[0]
                const sizeValue = sizeOption?.value ?? ''
                const newSku = skus[sizeValue] ?? skus[sizeValue.toUpperCase()] ?? skus[sizeValue.toLowerCase()]
                if (!newSku) return null
                return { id: edge.node.id, inventoryItem: { sku: newSku } }
              })
              .filter((v): v is { id: string; inventoryItem: { sku: string } } => v !== null)

            if (variantsToUpdate.length > 0) {
              const bulkResult = await client.graphql<BulkVariantResult>(bulkVariantUpdateMutation, {
                productId: gid,
                variants: variantsToUpdate,
              })
              if (bulkResult.productVariantsBulkUpdate.userErrors.length > 0) {
                errors.push(`SKU update ${productTitle}: ${bulkResult.productVariantsBulkUpdate.userErrors.map(e => e.message).join(', ')}`)
              }
            }

            success++
          } catch (e) {
            errors.push(`${gid}: ${e instanceof Error ? e.message : 'Unknown error'}`)
            failed++
          }
        }

        send(controller, 'done', { success, failed, errors })
      } catch (e) {
        send(controller, 'error', { error: e instanceof Error ? e.message : 'Failed' })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    },
  })
}
