import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

interface RequestBody {
  productIds: string[]
}

export async function POST(req: NextRequest) {
  try {
    const body: RequestBody = await req.json()
    const { productIds } = body

    if (!productIds?.length) {
      return NextResponse.json({ error: 'No products provided' }, { status: 400 })
    }

    if (productIds.length > 50) {
      return NextResponse.json({ error: 'Maximum 50 products per request' }, { status: 400 })
    }

    const client = clientFromEnv()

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

    const getProductQuery = `
      query GetProduct($id: ID!) {
        product(id: $id) {
          title
        }
      }
    `

    type ProductResult = { product: { title: string } | null }
    type DuplicateResult = {
      productDuplicate: {
        newProduct: { id: string; title: string; handle: string } | null
        userErrors: { field: string; message: string }[]
      }
    }

    let success = 0
    let failed = 0
    const errors: string[] = []

    for (const gid of productIds) {
      try {
        const productData = await client.graphql<ProductResult>(getProductQuery, { id: gid })
        if (!productData.product) {
          errors.push(`Product ${gid} not found`)
          failed++
          continue
        }

        const originalTitle = productData.product.title
        const newTitle = `${originalTitle} (Copy)`

        const result = await client.graphql<DuplicateResult>(duplicateMutation, {
          productId: gid,
          newTitle,
          newStatus: 'DRAFT',
        })

        if (result.productDuplicate.userErrors.length > 0) {
          errors.push(`${originalTitle}: ${result.productDuplicate.userErrors.map(e => e.message).join(', ')}`)
          failed++
        } else if (result.productDuplicate.newProduct) {
          success++
        } else {
          errors.push(`${originalTitle}: Unknown error`)
          failed++
        }
      } catch (e) {
        errors.push(`${gid}: ${e instanceof Error ? e.message : 'Unknown error'}`)
        failed++
      }
    }

    return NextResponse.json({ success, failed, errors })
  } catch (e) {
    console.error('duplicate-products error:', e)
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Duplicate failed' },
      { status: 500 }
    )
  }
}
