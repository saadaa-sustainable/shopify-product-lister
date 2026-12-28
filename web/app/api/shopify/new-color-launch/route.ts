import { BRAND_VENDOR } from '@/lib/brand'
import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { requireUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { colorGroup, COLOR_GROUP_NAMES } from '@/lib/color'
import { appendLaunchRun, type LaunchRun } from '@/lib/color-launch-history'
import { notifyLaunch } from '@/lib/launch-notify'
import { extractTagPrefix } from '@/lib/sku-generator'
import { normalizeNewProductWeights } from '@/lib/new-product-weights'

export const runtime = 'nodejs'

interface ColorEntry {
  colorName: string
  colorValue: string
  skus: Record<string, string>
  /** Storefront colour-family tag. Omitted → guessed from the name/value. */
  group?: string
  /** Opening on-hand stock per size. Missing sizes start at 0. */
  stock?: Record<string, number>
}

interface RequestBody {
  productIds: string[]
  colors: ColorEntry[]
}

const NEW_COLOR_TAGS = ['on_top_of_collection', 'new_launch', 'new_color_launch_products', 'new_color', 'PAUSE']


function replaceColorInTitle(title: string, oldColor: string, newColor: string): string {
  if (!oldColor.trim()) return title
  const escaped = oldColor.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return title.replace(new RegExp(escaped, 'gi'), newColor.trim())
}

function slugify(str: string): string {
  return str.toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
}

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  const body: RequestBody = await req.json()
  const { productIds, colors } = body

  if (!productIds?.length) return NextResponse.json({ error: 'No products provided' }, { status: 400 })
  if (!colors?.length) return NextResponse.json({ error: 'No colors provided' }, { status: 400 })
  for (const c of colors) {
    if (!c.colorName?.trim()) return NextResponse.json({ error: 'All colors require a name' }, { status: 400 })
    if (!c.colorValue?.trim()) return NextResponse.json({ error: 'All colors require a value' }, { status: 400 })
    if (!c.skus || !Object.keys(c.skus).length) return NextResponse.json({ error: `Color "${c.colorName}" requires SKUs` }, { status: 400 })
  }

  const encoder = new TextEncoder()
  function send(controller: ReadableStreamDefaultController, event: string, data: unknown) {
    controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
  }

  const stream = new ReadableStream({
    async start(controller) {
      try {
        const client = clientFromEnv()
        let success = 0
        let failed = 0
        const errors: string[] = []
        const duplicatedIds: string[] = []
        const runCreated: LaunchRun['created'] = []
        const runSources: LaunchRun['sources'] = []
        let runFamily: string | null = null
        let familyUpdatedIds: string[] = []

        // One source per colour family. Family members share `custom.product_variants`, and
        // every member gets the new colours via that list at the end — so duplicating each
        // selected member would create N copies per colour (25 drafts from 5 sources × 5 colours).
        const familyQuery = `
          query GetFamily($id: ID!) {
            product(id: $id) { metafield(namespace: "custom", key: "product_variants") { value } }
          }
        `
        const covered = new Set<string>()
        const sourceIds: string[] = []
        let skippedSameFamily = 0
        for (const gid of productIds) {
          if (covered.has(gid)) { skippedSameFamily++; continue }
          sourceIds.push(gid)
          covered.add(gid)
          try {
            const fam = await client.graphql<{ product: { metafield: { value: string } | null } | null }>(familyQuery, { id: gid })
            const list: string[] = fam.product?.metafield?.value ? JSON.parse(fam.product.metafield.value) : []
            for (const id of list) covered.add(id)
          } catch { /* unknown family → treated as its own */ }
        }
        if (skippedSameFamily > 0) {
          errors.push(`Skipped ${skippedSameFamily} selected product(s) from the same colour family — one source per family is enough, every family member gets the new colours.`)
        }
        const total = colors.length * sourceIds.length

        const sourceQuery = `
          query GetSourceProduct($id: ID!) {
            product(id: $id) {
              title handle tags productType
              seo { description }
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
              product { id tags handle }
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

        const inventoryQuery = `
          query GetProductInventory($id: ID!) {
            product(id: $id) {
              variants(first: 100) {
                edges {
                  node {
                    selectedOptions { name value }
                    inventoryItem {
                      id
                      inventoryLevels(first: 10) {
                        edges { node { location { id } } }
                      }
                    }
                  }
                }
              }
            }
          }
        `

        const setInventoryMutation = `
          mutation SetInventoryToZero($input: InventorySetOnHandQuantitiesInput!) {
            inventorySetOnHandQuantities(input: $input) {
              inventoryAdjustmentGroup { reason }
              userErrors { field message }
            }
          }
        `

        type SourceResult = {
          product: {
            title: string
            handle: string
            tags: string[]
            productType: string
            seo: { description: string | null }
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
            product: { id: string; tags: string[]; handle: string } | null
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

        type InventoryResult = {
          product: {
            variants: {
              edges: {
                node: {
                  selectedOptions: { name: string; value: string }[]
                  inventoryItem: {
                    id: string
                    inventoryLevels: { edges: { node: { location: { id: string } } }[] }
                  }
                }
              }[]
            }
          } | null
        }

        type SetInventoryResult = {
          inventorySetOnHandQuantities: {
            inventoryAdjustmentGroup: { reason: string } | null
            userErrors: { field: string; message: string }[]
          }
        }

        for (let ci = 0; ci < colors.length; ci++) {
          const { colorName, colorValue, skus, stock } = colors[ci]

          for (let i = 0; i < sourceIds.length; i++) {
            const gid = sourceIds[i]
            const current = ci * sourceIds.length + i + 1

            try {
              send(controller, 'progress', {
                current, total, phase: 1, message: 'Fetching source product…', productName: 'Loading…',
                colorName, colorIndex: ci + 1, colorTotal: colors.length,
              })

              const sourceData = await client.graphql<SourceResult>(sourceQuery, { id: gid })
              if (!sourceData.product) {
                errors.push(`[${colorName}] Product ${gid} not found`)
                failed++
                continue
              }

              const source = sourceData.product
              if (ci === 0) {
                runSources.push({ id: gid, title: source.title, handle: source.handle })
                runFamily ??= extractTagPrefix(source.tags.join(', ')) || null
              }
              const oldColorName = source.metafield?.value?.trim() || ''
              const newTitle = oldColorName
                ? replaceColorInTitle(source.title, oldColorName, colorName.trim())
                : source.title

              send(controller, 'progress', {
                current, total, phase: 1, message: 'Fetching source product…', productName: source.title,
                colorName, colorIndex: ci + 1, colorTotal: colors.length,
              })

              send(controller, 'progress', {
                current, total, phase: 2, message: 'Duplicating with new title…', productName: source.title,
                colorName, colorIndex: ci + 1, colorTotal: colors.length,
              })

              const dupResult = await client.graphql<DuplicateResult>(duplicateMutation, {
                productId: gid,
                newTitle,
                newStatus: 'DRAFT',
              })

              if (dupResult.productDuplicate.userErrors.length > 0) {
                errors.push(`[${colorName}] Duplicate ${source.title}: ${dupResult.productDuplicate.userErrors.map(e => e.message).join(', ')}`)
                failed++
                continue
              }

              const newProduct = dupResult.productDuplicate.newProduct
              if (!newProduct) {
                errors.push(`[${colorName}] ${source.title}: No product returned from duplicate`)
                failed++
                continue
              }

              try {
                const mediaData = await client.graphql<MediaResult>(getMediaQuery, { id: newProduct.id })
                const mediaIds = mediaData.product?.media?.edges?.map(e => e.node.id) ?? []
                if (mediaIds.length > 0) {
                  const delResult = await client.graphql<DeleteMediaResult>(deleteMediaMutation, {
                    productId: newProduct.id,
                    mediaIds,
                  })
                  if (delResult.productDeleteMedia.userErrors.length > 0) {
                    errors.push(`[${colorName}] Media delete ${newTitle}: ${delResult.productDeleteMedia.userErrors.map(e => e.message).join(', ')}`)
                  }
                }
              } catch (e) {
                errors.push(`[${colorName}] Media delete ${newTitle} failed: ${e instanceof Error ? e.message : 'Unknown'}`)
              }

              try {
                // Drop the source colour's group tag (Black/Green/…) and add the new colour's group.
                const group = colors[ci].group?.trim() || colorGroup(colorName, colorValue)
                const tags = Array.from(new Set([
                  ...source.tags.filter(t => !COLOR_GROUP_NAMES.has(t)),
                  ...(group ? [group] : []),
                  ...NEW_COLOR_TAGS,
                ]))
                const updateResult = await client.graphql<UpdateProductResult>(updateProductMutation, {
                  product: {
                    id: newProduct.id,
                    tags,
                    vendor: BRAND_VENDOR,
                    handle: slugify(newTitle),
                    // Clear the colour-specific SEO title but carry the family's meta description over:
                    // new colours were landing with no description at all.
                    seo: { title: '', description: source.seo?.description ?? '' },
                  },
                })
                if (updateResult.productUpdate.userErrors.length > 0) {
                  errors.push(`[${colorName}] Product update ${newTitle}: ${updateResult.productUpdate.userErrors.map(e => e.message).join(', ')}`)
                }
              } catch (e) {
                errors.push(`[${colorName}] Product update ${newTitle} failed: ${e instanceof Error ? e.message : 'Unknown'}`)
              }

              send(controller, 'progress', {
                current, total, phase: 3, message: 'Setting color metafields…', productName: newTitle,
                colorName, colorIndex: ci + 1, colorTotal: colors.length,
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
                errors.push(`[${colorName}] Metafields ${newTitle}: ${metaResult.metafieldsSet.userErrors.map(e => e.message).join(', ')}`)
              }

              send(controller, 'progress', {
                current, total, phase: 4, message: 'Updating SKUs…', productName: newTitle,
                colorName, colorIndex: ci + 1, colorTotal: colors.length,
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
                  errors.push(`[${colorName}] SKU update ${newTitle}: ${bulkResult.productVariantsBulkUpdate.userErrors.map(e => e.message).join(', ')}`)
                }
              }

              // Seed inventory: the opening stock entered for each size, 0 for anything unset.
              try {
                const invData = await client.graphql<InventoryResult>(inventoryQuery, { id: newProduct.id })
                const setQuantities: { inventoryItemId: string; locationId: string; quantity: number }[] = []
                for (const edge of invData.product?.variants?.edges ?? []) {
                  const itemId = edge.node.inventoryItem.id
                  const sizeOpt = edge.node.selectedOptions?.find(o => o.name.toLowerCase() === 'size') ?? edge.node.selectedOptions?.[0]
                  const size = sizeOpt?.value ?? ''
                  const qty = Number(stock?.[size] ?? stock?.[size.toUpperCase()] ?? 0) || 0
                  for (const lvl of edge.node.inventoryItem.inventoryLevels.edges) {
                    setQuantities.push({ inventoryItemId: itemId, locationId: lvl.node.location.id, quantity: qty })
                  }
                }
                if (setQuantities.length > 0) {
                  const invResult = await client.graphql<SetInventoryResult>(setInventoryMutation, {
                    input: { reason: 'correction', setQuantities },
                  })
                  if (invResult.inventorySetOnHandQuantities.userErrors.length > 0) {
                    errors.push(`[${colorName}] Inventory reset ${newTitle}: ${invResult.inventorySetOnHandQuantities.userErrors.map(e => e.message).join(', ')}`)
                  }
                }
              } catch (e) {
                errors.push(`[${colorName}] Inventory reset ${newTitle} failed: ${e instanceof Error ? e.message : 'Unknown'}`)
              }

              try {
                await normalizeNewProductWeights(client, newProduct.id)
              } catch (e) {
                errors.push(`[${colorName}] Draft created for ${newTitle} (${newProduct.id}), but weights could not be verified in grams: ${e instanceof Error ? e.message : String(e)}`)
                failed++
                continue
              }

              duplicatedIds.push(newProduct.id)
              runCreated.push({ id: newProduct.id, title: newTitle, handle: slugify(newTitle), color: colorName.trim(), sourceId: gid })
              success++
            } catch (e) {
              errors.push(`[${colorName}] ${gid}: ${e instanceof Error ? e.message : 'Unknown error'}`)
              failed++
            }
          }
        }

        if (duplicatedIds.length > 0) {
          send(controller, 'progress', {
            current: total, total, phase: 5,
            message: 'Updating product variant family…', productName: '',
            colorName: '', colorIndex: colors.length, colorTotal: colors.length,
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

            const metaData = await client.graphql<VariantsMetaResult>(getVariantsMetaQuery, { id: sourceIds[0] })
            const existingRaw = metaData.product?.metafield?.value
            const existingList: string[] = existingRaw ? JSON.parse(existingRaw) : []

            const seen = new Set<string>(existingList)
            for (const id of sourceIds) seen.add(id)
            for (const id of duplicatedIds) seen.add(id)
            const masterList = Array.from(seen)
            familyUpdatedIds = masterList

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

        // Persist the run so the page can show what it created and which existing products it touched.
        try {
          let familyUpdated: LaunchRun['familyUpdated'] = []
          if (familyUpdatedIds.length) {
            const d = await client.graphql<{ nodes: ({ id: string; title: string } | null)[] }>(
              `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id title } } }`, { ids: familyUpdatedIds.slice(0, 100) })
            familyUpdated = d.nodes.filter((n): n is { id: string; title: string } => !!n?.id)
          }
          await appendLaunchRun(client, {
            id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
            ts: new Date().toISOString(),
            user: caller?.name ?? 'Unknown',
            family: runFamily,
            colors: colors.map(c => ({ name: c.colorName.trim(), value: c.colorValue.trim(), group: colorGroup(c.colorName, c.colorValue), skus: Object.keys(c.skus ?? {}).length })),
            sources: runSources,
            skippedSameFamily,
            created: runCreated,
            familyUpdated,
            success, failed, errors,
          })
        } catch (e) {
          errors.push(`History not saved: ${e instanceof Error ? e.message : 'Unknown'}`)
        }

        void notifyLaunch({
          user: caller?.name ?? 'Unknown',
          colors: colors.map(c => c.colorName.trim()),
          created: success,
          failed,
          family: runFamily,
          products: runCreated.map(c => ({ title: c.title })),
          errors,
        })

        send(controller, 'done', { success, failed, errors })
        logChange(
          caller?.name ?? 'Unknown',
          caller?.role ?? '',
          'New Color Launch',
          `${success}/${total} products created (${failed} failed) · ${colors.length} color(s): ${colors.map(c => c.colorName).join(', ')}`,
        )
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
