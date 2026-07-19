import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { baseSku } from '@/lib/sku-base'

export const runtime = 'nodejs'

type FilterField = 'tag' | 'title' | 'status' | 'vendor' | 'product_type'
type FilterOperator = 'contains_all' | 'contains_any' | 'equals' | 'not_contains'

interface FilterRule {
  field: FilterField
  operator: FilterOperator
  value: string
}

interface RequestBody {
  filters: FilterRule[]
  matchAny?: boolean
  includePrice?: boolean
  includeImages?: boolean
  includeOptions?: boolean
}

const FILTER_FIELDS = new Set<FilterField>(['tag', 'title', 'status', 'vendor', 'product_type'])
const FILTER_OPERATORS = new Set<FilterOperator>(['contains_all', 'contains_any', 'equals', 'not_contains'])

export function validateProductSearchFilters(filters: unknown): string | null {
  if (!Array.isArray(filters) || !filters.length) return 'No filters provided'
  if (filters.length > 10) return 'A maximum of 10 filters is allowed'
  for (const filter of filters) {
    if (!filter || typeof filter !== 'object') return 'Each filter must be an object'
    const { field, operator, value } = filter as Record<string, unknown>
    if (!FILTER_FIELDS.has(field as FilterField)) return 'Invalid filter field'
    if (!FILTER_OPERATORS.has(operator as FilterOperator)) return 'Invalid filter operator'
    if (typeof value !== 'string' || !value.trim()) return 'Every filter needs a value'
    if (value.length > 200) return 'Filter values must be 200 characters or fewer'
  }
  return null
}

function escapeSearchValue(value: string): string {
  return value.replace(/[\\:()"*]/g, '\\$&')
}

export function buildShopifyQuery(filters: FilterRule[], matchAny = false): string {
  const parts: string[] = []

  for (const f of filters) {
    const value = f.value.trim()
    const keywords = value.split(/\s+/).filter(Boolean).map(escapeSearchValue)
    if (!keywords.length) continue

    const fieldMap: Record<FilterField, string> = {
      tag: 'tag',
      title: 'title',
      status: 'status',
      vendor: 'vendor',
      product_type: 'product_type',
    }
    const field = fieldMap[f.field]

    switch (f.operator) {
      case 'contains_all':
        parts.push(keywords.length > 1
          ? `(${keywords.map(k => `${field}:*${k}*`).join(' AND ')})`
          : `${field}:*${keywords[0]}*`)
        break
      case 'contains_any':
        parts.push(`(${keywords.map(k => `${field}:*${k}*`).join(' OR ')})`)
        break
      case 'equals':
        parts.push(`${field}:"${escapeSearchValue(value)}"`)
        break
      case 'not_contains':
        parts.push(keywords.length > 1
          ? `(${keywords.map(k => `-${field}:*${k}*`).join(' AND ')})`
          : `-${field}:*${keywords[0]}*`)
        break
    }
  }

  const query = parts.join(matchAny ? ' OR ' : ' AND ')
  return matchAny && parts.length > 1 ? `(${query})` : query
}

export async function POST(req: NextRequest) {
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
