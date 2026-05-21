import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import path from 'path'
import fs from 'fs'

export const runtime = 'nodejs'

interface TransformSettings {
  titleSuffix: string
  productTypeSuffix: string
  tagSuffix: string
  urlSuffix: string
  newPrice: string
}

interface RequestBody {
  productIds: string[]
  transform?: TransformSettings
  sheetTabName?: string
  originalPrice?: string
}

interface DuplicatedProduct {
  id: string
  originalHandle: string
  originalUrl: string
  newHandle: string
  newUrl: string
}

function parseMoney(value: string): number | null {
  const normalized = value.trim().replace(/,/g, '')
  if (!normalized) return null
  const parsed = Number(normalized)
  if (!Number.isFinite(parsed)) return null
  return parsed
}

function formatMoney(value: number): string {
  return value.toFixed(2).replace(/\.00$/, '')
}

function escapeShopifySearchValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size))
  return chunks
}

function loadCredentials(): Record<string, unknown> | null {
  try {
    const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64
    if (b64) return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
    const fp = process.env.GOOGLE_SHEETS_CREDENTIALS_PATH
    if (fp) {
      for (const p of [path.resolve(process.cwd(), fp), path.resolve(process.cwd(), '..', fp)])
        if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'))
    }
  } catch { /* */ }
  return null
}

export async function POST(req: NextRequest) {
  try {
    const body: RequestBody = await req.json()
    const { productIds, transform, sheetTabName, originalPrice } = body

    if (!productIds?.length) {
      return NextResponse.json({ error: 'No products provided' }, { status: 400 })
    }

    if (productIds.length > 50) {
      return NextResponse.json({ error: 'Maximum 50 products per request' }, { status: 400 })
    }

    // Pre-check: Verify sheet access BEFORE any product duplication
    if (sheetTabName) {
      const sheetId = process.env.DUPLICATE_SHEET_ID || process.env.GOOGLE_SHEET_ID
      const creds = loadCredentials()

      if (!creds || !sheetId) {
        return NextResponse.json({
          error: 'Sheet not configured. Cannot proceed without sheet logging.',
        }, { status: 400 })
      }

      try {
        const { google } = await import('googleapis')
        const auth = new google.auth.GoogleAuth({
          credentials: creds,
          scopes: ['https://www.googleapis.com/auth/spreadsheets'],
        })
        const sheets = google.sheets({ version: 'v4', auth })

        // Test access by reading sheet metadata
        await sheets.spreadsheets.get({ spreadsheetId: sheetId, fields: 'spreadsheetId' })
      } catch (e) {
        return NextResponse.json({
          error: `Sheet access failed: ${e instanceof Error ? e.message : 'Permission denied'}. Fix sheet permissions before duplicating.`,
        }, { status: 400 })
      }
    }

    const client = clientFromEnv()

    const getProductQuery = `
      query GetProduct($id: ID!) {
        product(id: $id) {
          title
          handle
          productType
          tags
          variants(first: 100) {
            edges {
              node {
                id
                price
              }
            }
          }
        }
      }
    `

    const checkHandleQuery = `
      query CheckHandle($handle: String!) {
        productByHandle(handle: $handle) {
          id
        }
      }
    `

    const duplicateMutation = `
      mutation DuplicateProduct($productId: ID!, $newTitle: String!, $newStatus: ProductStatus) {
        productDuplicate(
          productId: $productId
          newTitle: $newTitle
          newStatus: $newStatus
          includeImages: true
        ) {
          newProduct {
            id
            title
            handle
          }
          userErrors {
            field
            message
          }
        }
      }
    `

    const updateProductMutation = `
      mutation UpdateProduct($product: ProductUpdateInput!) {
        productUpdate(product: $product) {
          product {
            id
            handle
            productType
            tags
          }
          userErrors {
            field
            message
          }
        }
      }
    `

    const bulkVariantUpdateMutation = `
      mutation BulkUpdateVariants($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
        productVariantsBulkUpdate(productId: $productId, variants: $variants) {
          productVariants {
            id
            price
            compareAtPrice
          }
          userErrors {
            field
            message
          }
        }
      }
    `

    type ProductResult = {
      product: {
        title: string
        handle: string
        productType: string
        tags: string[]
        variants: { edges: { node: { id: string; price: string } }[] }
      } | null
    }

    type DuplicateResult = {
      productDuplicate: {
        newProduct: { id: string; title: string; handle: string } | null
        userErrors: { field: string; message: string }[]
      }
    }

    type UpdateProductResult = {
      productUpdate: {
        product: { id: string; handle: string; productType: string; tags: string[] } | null
        userErrors: { field: string; message: string }[]
      }
    }

    type BulkVariantResult = {
      productVariantsBulkUpdate: {
        productVariants: { id: string; price: string; compareAtPrice: string | null }[] | null
        userErrors: { field: string; message: string }[]
      }
    }

    const taggedProductsQuery = `
      query TaggedProducts($query: String!, $cursor: String) {
        products(first: 250, query: $query, after: $cursor) {
          edges {
            cursor
            node {
              id
              tags
            }
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `

    const setMetafieldsMutation = `
      mutation SetProductVariantsMetafield($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          metafields {
            owner {
              ... on Product {
                id
              }
            }
            namespace
            key
          }
          userErrors {
            field
            message
          }
        }
      }
    `

    type TaggedProductsResult = {
      products: {
        edges: { node: { id: string; tags: string[] } }[]
        pageInfo: { hasNextPage: boolean; endCursor: string | null }
      }
    }

    type SetMetafieldsResult = {
      metafieldsSet: {
        metafields: { namespace: string; key: string }[] | null
        userErrors: { field: string[] | null; message: string }[]
      }
    }

    let success = 0
    let failed = 0
    const errors: string[] = []
    const duplicated: DuplicatedProduct[] = []

    for (const gid of productIds) {
      try {
        const productData = await client.graphql<ProductResult>(getProductQuery, { id: gid })
        if (!productData.product) {
          errors.push(`Product ${gid} not found`)
          failed++
          continue
        }

        const original = productData.product
        const originalHandle = original.handle

        if (transform?.urlSuffix) {
          const targetHandle = `${originalHandle}${transform.urlSuffix}`
          type HandleCheckResult = { productByHandle: { id: string } | null }
          const handleCheck = await client.graphql<HandleCheckResult>(checkHandleQuery, { handle: targetHandle })
          if (handleCheck.productByHandle) {
            errors.push(`${original.title}: Handle "${targetHandle}" already exists. Skipped.`)
            failed++
            continue
          }
        }

        const newTitle = transform?.titleSuffix
          ? `${original.title}${transform.titleSuffix}`
          : original.title

        const result = await client.graphql<DuplicateResult>(duplicateMutation, {
          productId: gid,
          newTitle,
          newStatus: 'DRAFT',
        })

        if (result.productDuplicate.userErrors.length > 0) {
          errors.push(`Duplicate ${original.title}: ${result.productDuplicate.userErrors.map(e => e.message).join(', ')}`)
          failed++
          continue
        }

        const newProduct = result.productDuplicate.newProduct
        if (!newProduct) {
          errors.push(`${original.title}: No product returned`)
          failed++
          continue
        }

        let finalHandle = newProduct.handle

        if (transform) {
          const updateInput: Record<string, unknown> = { id: newProduct.id }
          let needsUpdate = false

          if (transform.productTypeSuffix) {
            const suffix = transform.productTypeSuffix.trim()
            const newType = original.productType
              ? `${original.productType} ${suffix}`
              : suffix
            updateInput.productType = newType
            needsUpdate = true
          }

          if (transform.tagSuffix) {
            updateInput.tags = [...original.tags, transform.tagSuffix]
            needsUpdate = true
          }

          if (transform.urlSuffix) {
            updateInput.handle = `${originalHandle}${transform.urlSuffix}`
            finalHandle = `${originalHandle}${transform.urlSuffix}`
            needsUpdate = true
          }

          if (needsUpdate) {
            try {
              const updateResult = await client.graphql<UpdateProductResult>(updateProductMutation, {
                product: updateInput,
              })
              if (updateResult.productUpdate.userErrors.length > 0) {
                errors.push(`Update ${original.title}: ${updateResult.productUpdate.userErrors.map(e => `${e.field}: ${e.message}`).join(', ')}`)
              } else if (updateResult.productUpdate.product) {
                finalHandle = updateResult.productUpdate.product.handle
              }
            } catch (e) {
              errors.push(`Update ${original.title} failed: ${e instanceof Error ? e.message : 'Unknown'}`)
            }
          }

          {
            const newVariantsQuery = `
              query GetNewProductVariants($id: ID!) {
                product(id: $id) {
                  variants(first: 100) {
                    edges {
                      node {
                        id
                        price
                      }
                    }
                  }
                }
              }
            `
            type NewVariantsResult = { product: { variants: { edges: { node: { id: string; price: string } }[] } } | null }

            try {
              const newVariantsData = await client.graphql<NewVariantsResult>(newVariantsQuery, { id: newProduct.id })
              const variantEdges = newVariantsData.product?.variants?.edges ?? []

              if (variantEdges.length > 0) {
                const newPrice = transform.newPrice ? parseMoney(transform.newPrice) : null
                if (transform.newPrice && newPrice === null) {
                  errors.push(`Price update ${original.title}: "${transform.newPrice}" is not a valid price`)
                } else {
                  const variantsInput = variantEdges.map(edge => {
                    const basePrice = newPrice ?? parseMoney(edge.node.price)
                    const input: { id: string; price?: string; compareAtPrice?: string } = { id: edge.node.id }
                    if (newPrice !== null) input.price = transform.newPrice
                    if (basePrice !== null) input.compareAtPrice = formatMoney(basePrice * 2)
                    return input
                  })

                  const bulkResult = await client.graphql<BulkVariantResult>(bulkVariantUpdateMutation, {
                    productId: newProduct.id,
                    variants: variantsInput,
                  })

                  if (bulkResult.productVariantsBulkUpdate.userErrors.length > 0) {
                    errors.push(`Price update ${original.title}: ${bulkResult.productVariantsBulkUpdate.userErrors.map(e => e.message).join(', ')}`)
                  }
                }
              }
            } catch (e) {
              errors.push(`Price update ${original.title} failed: ${e instanceof Error ? e.message : 'Unknown'}`)
            }
          }
        }

        duplicated.push({
          id: newProduct.id,
          originalHandle,
          originalUrl: `https://saadaa.in/products/${originalHandle}`,
          newHandle: finalHandle,
          newUrl: `https://saadaa.in/products/${finalHandle}`,
        })

        success++
      } catch (e) {
        errors.push(`${gid}: ${e instanceof Error ? e.message : 'Unknown error'}`)
        failed++
      }
    }

    const tagForVariantsMetafield = transform?.tagSuffix?.trim()
    if (tagForVariantsMetafield && duplicated.length > 0) {
      try {
        const query = `tag:"${escapeShopifySearchValue(tagForVariantsMetafield)}"`
        const taggedProductIds = new Set<string>()
        let cursor: string | null = null

        while (true) {
          const taggedData: TaggedProductsResult = await client.graphql<TaggedProductsResult>(taggedProductsQuery, { query, cursor })
          for (const edge of taggedData.products.edges) {
            if (edge.node.tags.includes(tagForVariantsMetafield)) {
              taggedProductIds.add(edge.node.id)
            }
          }
          if (!taggedData.products.pageInfo.hasNextPage) break
          cursor = taggedData.products.pageInfo.endCursor
        }

        for (const duplicate of duplicated) taggedProductIds.add(duplicate.id)

        const productVariantRefs = Array.from(taggedProductIds)
        if (productVariantRefs.length > 0) {
          const metafields = productVariantRefs.map(productId => ({
            ownerId: productId,
            namespace: 'custom',
            key: 'product_variants',
            type: 'list.product_reference',
            value: JSON.stringify(productVariantRefs),
          }))

          for (const metafieldsBatch of chunkArray(metafields, 25)) {
            const metafieldResult = await client.graphql<SetMetafieldsResult>(setMetafieldsMutation, { metafields: metafieldsBatch })
            const metafieldErrors = metafieldResult.metafieldsSet.userErrors ?? []
            if (metafieldErrors.length > 0) {
              errors.push(`custom.product_variants update: ${metafieldErrors.map(e => e.message).join(', ')}`)
            }
          }
        }
      } catch (e) {
        errors.push(`custom.product_variants update failed: ${e instanceof Error ? e.message : 'Unknown'}`)
      }
    }

    let sheetTab: string | undefined
    if (sheetTabName && duplicated.length > 0) {
      const sheetId = process.env.DUPLICATE_SHEET_ID || process.env.GOOGLE_SHEET_ID
      const creds = loadCredentials()

      if (creds && sheetId) {
        try {
          const { google } = await import('googleapis')
          const auth = new google.auth.GoogleAuth({
            credentials: creds,
            scopes: ['https://www.googleapis.com/auth/spreadsheets'],
          })
          const sheets = google.sheets({ version: 'v4', auth })

          try {
            await sheets.spreadsheets.batchUpdate({
              spreadsheetId: sheetId,
              requestBody: {
                requests: [{
                  addSheet: {
                    properties: { title: sheetTabName },
                  },
                }],
              },
            })
          } catch {
            // Tab may already exist
          }

          const originalPriceStr = originalPrice || '?'
          const newPriceStr = transform?.newPrice || originalPriceStr

          const headerA = `${sheetTabName} ORIGINAL URL ${originalPriceStr}`
          const headerB = `${sheetTabName} TEST PRICE URL ${newPriceStr}`

          const rows = [
            [headerA, headerB],
            ...duplicated.map(d => [d.originalUrl, d.newUrl]),
          ]

          await sheets.spreadsheets.values.update({
            spreadsheetId: sheetId,
            range: `'${sheetTabName}'!A1`,
            valueInputOption: 'USER_ENTERED',
            requestBody: { values: rows },
          })

          sheetTab = sheetTabName
        } catch (e) {
          errors.push(`Sheet logging failed: ${e instanceof Error ? e.message : 'Unknown'}`)
        }
      } else {
        errors.push('Sheet not configured (missing credentials or GOOGLE_SHEET_ID)')
      }
    }

    return NextResponse.json({ success, failed, errors, sheetTab })
  } catch (e) {
    console.error('duplicate-products error:', e)
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Duplicate failed' },
      { status: 500 }
    )
  }
}
