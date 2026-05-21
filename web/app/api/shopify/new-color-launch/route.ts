import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

interface RequestBody {
  productIds: string[]
  colorName: string
  colorValue: string
  skus: Record<string, string>  // size → SKU
}

const NEW_COLOR_TAGS = ['on_top_of_collection', 'new_launch', 'new_color_launch_products', 'new_color', 'PAUSE']

function replaceColorInTitle(title: string, oldColor: string, newColor: string): string {
  if (!oldColor.trim()) return title
  const escaped = oldColor.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return title.replace(new RegExp(escaped, 'gi'), newColor.trim())
}

export async function POST(req: NextRequest) {
  const body: RequestBody = await req.json()
  const { productIds, colorName, colorValue, skus } = body

  if (!productIds?.length) return NextResponse.json({ error: 'No products provided' }, { status: 400 })
  if (!colorName?.trim()) return NextResponse.json({ error: 'Color name is required' }, { status: 400 })
  if (!colorValue?.trim()) return NextResponse.json({ error: 'Color value is required' }, { status: 400 })
  if (!skus || !Object.keys(skus).length) return NextResponse.json({ error: 'SKU map is required' }, { status: 400 })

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
        const duplicatedIds: string[] = []   // GIDs of newly created products
        const sourceIds: string[] = productIds  // originals

        const sourceQuery = `
          query GetSourceProduct($id: ID!) {
            product(id: $id) {
              title handle tags productType
              metafield(namespace: "custom", key: "product_variant_name") { value }
              variants(first: 100) { edges { node { id price } } }
            }
          }
        `

        const duplicateMutation = `
          mutation DuplicateProduct($productId: ID!, $newTitle: String!, $newStatus: ProductStatus) {
            productDuplicate(
              productId: $productId
              newTitle: $newTitle
              newStatus: $newStatus
              includeImages: false
            ) {
              newProduct { id title handle }
              userErrors { field message }
            }
          }
        `

        const getMediaQuery = `
          query GetProductMedia($id: ID!) {
            product(id: $id) {
              media(first: 250) { edges { node { id } } }
            }
          }
        `

        const deleteMediaMutation = `
          mutation DeleteProductMedia($productId: ID!, $mediaIds: [ID!]!) {
            productDeleteMedia(productId: $productId, mediaIds: $mediaIds) {
              deletedMediaIds
              userErrors { field message }
            }
          }
        `

        const updateProductMutation = `
          mutation UpdateProduct($product: ProductUpdateInput!) {
            productUpdate(product: $product) {
              product { id tags }
              userErrors { field message }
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

        const newVariantsQuery = `
          query GetNewProductVariants($id: ID!) {
            product(id: $id) {
              variants(first: 100) {
                edges { node { id selectedOptions { name value } } }
              }
            }
          }
        `

        type SourceResult = {
          product: {
            title: string
            handle: string
            tags: string[]
            productType: string
            metafield: { value: string } | null
            variants: { edges: { node: { id: string; price: string } }[] }
          } | null
        }

        type DuplicateResult = {
          productDuplicate: {
            newProduct: { id: string; title: string; handle: string } | null
            userErrors: { field: string; message: string }[]
          }
        }

        type MediaResult = {
          product: { media: { edges: { node: { id: string } }[] } } | null
        }

        type DeleteMediaResult = {
          productDeleteMedia: {
            deletedMediaIds: string[]
            userErrors: { field: string; message: string }[]
          }
        }

        type UpdateProductResult = {
          productUpdate: {
            product: { id: string; tags: string[] } | null
            userErrors: { field: string; message: string }[]
          }
        }

        type MetafieldsResult = {
          metafieldsSet: {
            metafields: { namespace: string; key: string }[] | null
            userErrors: { field: string[] | null; message: string }[]
          }
        }

        type NewVariantsResult = {
          product: {
            variants: { edges: { node: { id: string; selectedOptions: { name: string; value: string }[] } }[] }
          } | null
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
            // Phase 1: Fetch source
            send(controller, 'progress', {
              current: i + 1, total, phase: 1, message: 'Fetching source product…', productName: 'Loading…',
            })

            const sourceData = await client.graphql<SourceResult>(sourceQuery, { id: gid })
            if (!sourceData.product) {
              errors.push(`Product ${gid} not found`)
              failed++
              continue
            }

            const source = sourceData.product
            const oldColorName = source.metafield?.value?.trim() || ''
            const newTitle = oldColorName
              ? replaceColorInTitle(source.title, oldColorName, colorName.trim())
              : source.title

            send(controller, 'progress', {
              current: i + 1, total, phase: 1, message: 'Fetching source product…', productName: source.title,
            })

            // Phase 2: Duplicate with new title, no images
            send(controller, 'progress', {
              current: i + 1, total, phase: 2, message: 'Duplicating with new title…', productName: source.title,
            })

            const dupResult = await client.graphql<DuplicateResult>(duplicateMutation, {
              productId: gid,
              newTitle,
              newStatus: 'DRAFT',
            })

            if (dupResult.productDuplicate.userErrors.length > 0) {
              errors.push(`Duplicate ${source.title}: ${dupResult.productDuplicate.userErrors.map(e => e.message).join(', ')}`)
              failed++
              continue
            }

            const newProduct = dupResult.productDuplicate.newProduct
            if (!newProduct) {
              errors.push(`${source.title}: No product returned from duplicate`)
              failed++
              continue
            }

            // Delete any stray media that may have been copied
            try {
              const mediaData = await client.graphql<MediaResult>(getMediaQuery, { id: newProduct.id })
              const mediaIds = mediaData.product?.media?.edges?.map(e => e.node.id) ?? []
              if (mediaIds.length > 0) {
                const delResult = await client.graphql<DeleteMediaResult>(deleteMediaMutation, {
                  productId: newProduct.id,
                  mediaIds,
                })
                if (delResult.productDeleteMedia.userErrors.length > 0) {
                  errors.push(`Media delete ${newTitle}: ${delResult.productDeleteMedia.userErrors.map(e => e.message).join(', ')}`)
                }
              }
            } catch (e) {
              errors.push(`Media delete ${newTitle} failed: ${e instanceof Error ? e.message : 'Unknown'}`)
            }

            // Add new-color tags (skip any already present on source)
            const existingTagSet = new Set(source.tags)
            const tagsToAdd = NEW_COLOR_TAGS.filter(t => !existingTagSet.has(t))
            if (tagsToAdd.length > 0) {
              try {
                const tagResult = await client.graphql<UpdateProductResult>(updateProductMutation, {
                  product: { id: newProduct.id, tags: [...source.tags, ...tagsToAdd] },
                })
                if (tagResult.productUpdate.userErrors.length > 0) {
                  errors.push(`Tag update ${newTitle}: ${tagResult.productUpdate.userErrors.map(e => e.message).join(', ')}`)
                }
              } catch (e) {
                errors.push(`Tag update ${newTitle} failed: ${e instanceof Error ? e.message : 'Unknown'}`)
              }
            }

            // Phase 3: Set color metafields
            send(controller, 'progress', {
              current: i + 1, total, phase: 3, message: 'Setting color metafields…', productName: newTitle,
            })

            const metafields = [
              {
                ownerId: newProduct.id,
                namespace: 'custom',
                key: 'product_variant_name',
                type: 'single_line_text_field',
                value: colorName.trim(),
              },
              {
                ownerId: newProduct.id,
                namespace: 'custom',
                key: 'product_variant_value',
                type: 'single_line_text_field',
                value: colorValue.trim(),
              },
            ]

            const metaResult = await client.graphql<MetafieldsResult>(setMetafieldsMutation, { metafields })
            if (metaResult.metafieldsSet.userErrors.length > 0) {
              errors.push(`Metafields ${newTitle}: ${metaResult.metafieldsSet.userErrors.map(e => e.message).join(', ')}`)
            }

            // Phase 4: Update variant SKUs
            send(controller, 'progress', {
              current: i + 1, total, phase: 4, message: 'Updating SKUs…', productName: newTitle,
            })

            const newVariantsData = await client.graphql<NewVariantsResult>(newVariantsQuery, { id: newProduct.id })
            const variantEdges = newVariantsData.product?.variants?.edges ?? []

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
                productId: newProduct.id,
                variants: variantsToUpdate,
              })
              if (bulkResult.productVariantsBulkUpdate.userErrors.length > 0) {
                errors.push(`SKU update ${newTitle}: ${bulkResult.productVariantsBulkUpdate.userErrors.map(e => e.message).join(', ')}`)
              }
            }

            duplicatedIds.push(newProduct.id)
            success++
          } catch (e) {
            errors.push(`${gid}: ${e instanceof Error ? e.message : 'Unknown error'}`)
            failed++
          }
        }

        // Append new products to custom.product_variants family list on ALL related products
        if (duplicatedIds.length > 0) {
          send(controller, 'progress', {
            current: total, total, phase: 5,
            message: 'Updating product variant family…', productName: '',
          })

          try {
            const getVariantsMetaQuery = `
              query GetProductVariantsMeta($id: ID!) {
                product(id: $id) {
                  metafield(namespace: "custom", key: "product_variants") { value }
                }
              }
            `
            type VariantsMetaResult = {
              product: { metafield: { value: string } | null } | null
            }
            type SetVariantsMetaResult = {
              metafieldsSet: {
                metafields: { namespace: string; key: string }[] | null
                userErrors: { field: string[] | null; message: string }[]
              }
            }

            // Fetch existing family list from first source product
            const metaData = await client.graphql<VariantsMetaResult>(getVariantsMetaQuery, { id: sourceIds[0] })
            const existingRaw = metaData.product?.metafield?.value
            const existingList: string[] = existingRaw ? JSON.parse(existingRaw) : []

            // Build deduplicated master list: existing + sources + new duplicates
            const seen = new Set<string>(existingList)
            for (const id of sourceIds) seen.add(id)
            for (const id of duplicatedIds) seen.add(id)
            const masterList = Array.from(seen)

            // Update metafield on every product in the master list
            const allToUpdate = masterList
            const chunks: string[][] = []
            for (let i = 0; i < allToUpdate.length; i += 25) chunks.push(allToUpdate.slice(i, i + 25))

            for (const chunk of chunks) {
              const metafields = chunk.map(productId => ({
                ownerId: productId,
                namespace: 'custom',
                key: 'product_variants',
                type: 'list.product_reference',
                value: JSON.stringify(masterList),
              }))
              const result = await client.graphql<SetVariantsMetaResult>(setMetafieldsMutation, { metafields })
              const errs = result.metafieldsSet.userErrors ?? []
              if (errs.length > 0) {
                errors.push(`product_variants update: ${errs.map(e => e.message).join(', ')}`)
              }
            }
          } catch (e) {
            errors.push(`product_variants family update failed: ${e instanceof Error ? e.message : 'Unknown'}`)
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
