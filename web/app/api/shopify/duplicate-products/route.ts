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
  originalHandle: string
  originalUrl: string
  newHandle: string
  newUrl: string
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

    const client = clientFromEnv()
    const storeDomain = process.env.SHOPIFY_STORE ?? ''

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
      mutation UpdateProduct($input: ProductInput!) {
        productUpdate(input: $input) {
          product {
            id
            handle
          }
          userErrors {
            field
            message
          }
        }
      }
    `

    const updateVariantMutation = `
      mutation UpdateVariant($input: ProductVariantInput!) {
        productVariantUpdate(input: $input) {
          productVariant {
            id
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
        product: { id: string; handle: string } | null
        userErrors: { field: string; message: string }[]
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

        const newTitle = transform?.titleSuffix
          ? `${original.title}${transform.titleSuffix}`
          : `${original.title} (Copy)`

        const result = await client.graphql<DuplicateResult>(duplicateMutation, {
          productId: gid,
          newTitle,
          newStatus: 'DRAFT',
        })

        if (result.productDuplicate.userErrors.length > 0) {
          errors.push(`${original.title}: ${result.productDuplicate.userErrors.map(e => e.message).join(', ')}`)
          failed++
          continue
        }

        const newProduct = result.productDuplicate.newProduct
        if (!newProduct) {
          errors.push(`${original.title}: Unknown error`)
          failed++
          continue
        }

        if (transform) {
          const updateInput: Record<string, unknown> = { id: newProduct.id }

          if (transform.productTypeSuffix && original.productType) {
            updateInput.productType = `${original.productType}${transform.productTypeSuffix}`
          }

          if (transform.tagSuffix && original.tags.length > 0) {
            updateInput.tags = original.tags.map(t => `${t}${transform.tagSuffix}`)
          }

          if (transform.urlSuffix) {
            updateInput.handle = `${originalHandle}${transform.urlSuffix}`
          }

          if (Object.keys(updateInput).length > 1) {
            const updateResult = await client.graphql<UpdateProductResult>(updateProductMutation, {
              input: updateInput,
            })
            if (updateResult.productUpdate.userErrors.length > 0) {
              errors.push(`${original.title} update: ${updateResult.productUpdate.userErrors.map(e => e.message).join(', ')}`)
            }
          }

          if (transform.newPrice) {
            const newVariantsQuery = `
              query GetNewProductVariants($id: ID!) {
                product(id: $id) {
                  variants(first: 100) {
                    edges {
                      node {
                        id
                      }
                    }
                  }
                }
              }
            `
            type NewVariantsResult = { product: { variants: { edges: { node: { id: string } }[] } } | null }
            const newVariantsData = await client.graphql<NewVariantsResult>(newVariantsQuery, { id: newProduct.id })

            for (const edge of newVariantsData.product?.variants?.edges ?? []) {
              try {
                await client.graphql(updateVariantMutation, {
                  input: {
                    id: edge.node.id,
                    price: transform.newPrice,
                  },
                })
              } catch (e) {
                errors.push(`Variant price update: ${e instanceof Error ? e.message : 'Unknown'}`)
              }
            }
          }
        }

        const finalHandle = transform?.urlSuffix ? `${originalHandle}${transform.urlSuffix}` : newProduct.handle

        duplicated.push({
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

    let sheetTab: string | undefined
    if (sheetTabName && duplicated.length > 0) {
      const sheetId = process.env.GOOGLE_SHEET_ID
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
          console.error('Sheet logging error:', e)
          errors.push(`Sheet logging failed: ${e instanceof Error ? e.message : 'Unknown'}`)
        }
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
