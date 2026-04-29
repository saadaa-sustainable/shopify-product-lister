import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const tag = req.nextUrl.searchParams.get('tag')?.trim()
  if (!tag) return NextResponse.json({ error: 'tag required' }, { status: 400 })

  try {
    const client = clientFromEnv()

    // Fetch up to 250 products with this tag, including first variant price
    const gql = `
      query ProductsByTag($q: String!, $cursor: String) {
        products(first: 50, query: $q, after: $cursor) {
          pageInfo { hasNextPage endCursor }
          edges {
            node {
              id
              title
              handle
              tags
              featuredImage { url }
              variants(first: 1) {
                edges {
                  node {
                    price
                    compareAtPrice
                  }
                }
              }
            }
          }
        }
      }
    `

    type ProductNode = {
      id: string
      title: string
      handle: string
      tags: string[]
      featuredImage: { url: string } | null
      variants: { edges: { node: { price: string; compareAtPrice: string | null } }[] }
    }
    type ProductsPage = {
      products: {
        pageInfo: { hasNextPage: boolean; endCursor: string }
        edges: { node: ProductNode }[]
      }
    }

    const products: {
      id: string
      title: string
      handle: string
      image: string | null
      currentPricePaise: number
      currentComparePaise: number
      category: 'MEN' | 'WOMEN' | 'UNISEX'
    }[] = []

    let cursor: string | null = null
    while (true) {
      const data: ProductsPage = await client.graphql<ProductsPage>(gql, { q: `tag:${tag}`, cursor })
      for (const { node } of data.products.edges) {
        const variant = node.variants.edges[0]?.node
        const pricePaise   = Math.round(parseFloat(variant?.price ?? '0') * 100)
        const comparePaise = variant?.compareAtPrice
          ? Math.round(parseFloat(variant.compareAtPrice) * 100)
          : 0

        // Detect category from title
        const upper = node.title.toUpperCase()
        const cat: 'MEN' | 'WOMEN' | 'UNISEX' =
          upper.includes(' MEN ') || upper.includes(' MENS ') || upper.startsWith('MEN ')
            ? 'MEN'
            : upper.includes(' WOMEN ') || upper.includes(' WOMENS ') || upper.startsWith('WOMEN ')
            ? 'WOMEN'
            : 'UNISEX'

        products.push({
          id: node.id,
          title: node.title,
          handle: node.handle,
          image: node.featuredImage?.url ?? null,
          currentPricePaise: pricePaise,
          currentComparePaise: comparePaise,
          category: cat,
        })
      }
      if (!data.products.pageInfo.hasNextPage) break
      cursor = data.products.pageInfo.endCursor
    }

    return NextResponse.json({ products, tag })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
