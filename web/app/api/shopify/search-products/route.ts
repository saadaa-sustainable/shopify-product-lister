import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'
import { baseSku } from '@/lib/sku-base'

import { buildShopifyQuery, validateProductSearchFilters, type FilterRule } from '@/lib/product-search-query'

export const runtime = 'nodejs'

interface RequestBody {
  filters: FilterRule[]
  matchAny?: boolean
  includePrice?: boolean
  includeImages?: boolean
  includeOptions?: boolean
}

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const body: RequestBody = await req.json()
    const { filters, matchAny, includePrice, includeImages, includeOptions } = body

    const filterError = validateProductSearchFilters(filters)
    if (filterError) return NextResponse.json({ error: filterError }, { status: 400 })
    if (matchAny !== undefined && typeof matchAny !== 'boolean') {
      return NextResponse.json({ error: 'matchAny must be a boolean' }, { status: 400 })
    }

    const queryStr = buildShopifyQuery(filters, matchAny)
    if (!queryStr) {
      return NextResponse.json({ error: 'No valid filter values' }, { status: 400 })
    }

    const client = clientFromEnv()

    const priceFragment = includePrice ? `
              handle
              variants(first: 1) {
                edges {
                  node {
                    price
                  }
                }
              }` : ''

    const imagesFragment = includeImages ? `
              images(first: 30) {
                edges {
                  node {
                    id
                    url
                  }
                }
              }` : ''

    const optionsFragment = includeOptions ? `
              options { name values }` : ''

    const gql = `
      query SearchProducts($query: String!, $cursor: String) {
        products(first: 50, query: $query, after: $cursor) {
          edges {
            cursor
            node {
              id
              title
              status
              vendor
              productType
              tags
              handle
              featuredImage { url }
              variantsCount { count }
              skuVar: variants(first: 1) { edges { node { sku } } }
              ${priceFragment}
              ${imagesFragment}
              ${optionsFragment}
            }
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `

    type ProductNode = {
      id: string
      title: string
      status: string
      vendor: string
      productType: string
      tags: string[]
      featuredImage: { url: string } | null
      variantsCount: { count: number }
      handle: string
      skuVar?: { edges: { node: { sku: string | null } }[] }
      variants?: { edges: { node: { price: string } }[] }
      images?: { edges: { node: { id: string; url: string } }[] }
      options?: { name: string; values: string[] }[]
    }

    type ProductsResult = {
      products: {
        edges: { cursor: string; node: ProductNode }[]
        pageInfo: { hasNextPage: boolean; endCursor: string }
      }
    }

    const allProducts: ProductNode[] = []
    let cursor: string | null = null
    let pages = 0
    const maxPages = 4

    while (pages < maxPages) {
      if (req.signal.aborted) break
      const result: ProductsResult = await client.graphql<ProductsResult>(gql, { query: queryStr, cursor })
      for (const edge of result.products.edges) {
        allProducts.push(edge.node)
      }
      if (!result.products.pageInfo.hasNextPage) break
      cursor = result.products.pageInfo.endCursor
      pages++
    }

    const products = allProducts.map(p => ({
      id: p.id.replace('gid://shopify/Product/', ''),
      gid: p.id,
      title: p.title,
      status: p.status,
      vendor: p.vendor || '',
      productType: p.productType || '',
      tags: p.tags || [],
      image: p.featuredImage?.url || null,
      variantCount: p.variantsCount?.count ?? 0,
      handle: p.handle || '',
      sku: baseSku(p.skuVar?.edges?.[0]?.node?.sku || ''),
      price: p.variants?.edges?.[0]?.node?.price || '',
      images: p.images?.edges?.map(img => ({
        gid: img.node.id,
        id: img.node.id.split('/').pop()!,
        url: img.node.url,
      })) ?? [],
      options: p.options ?? [],
    }))

    return NextResponse.json({ products, query: queryStr })
  } catch (e) {
    console.error('search-products error:', e)
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Search failed' },
      { status: 500 }
    )
  }
}
