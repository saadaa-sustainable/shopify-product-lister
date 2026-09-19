import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { colourFromTitle, isBundleParent } from '@/lib/bundles'

export const runtime = 'nodejs'

const MAX = 100

export interface SourceProduct {
  handle: string
  title: string
  colour: string
  image: string | null
  status: string
  totalInventory: number | null
  styleCode: string | null
}

interface Node {
  handle: string
  title: string
  status: string
  productType: string | null
  templateSuffix: string | null
  totalInventory: number | null
  tags: string[]
  featuredImage: { url: string } | null
}

/**
 * Candidate member products for a new bundle, found by tag (the style code, e.g.
 * SDCP) or by free text. Each comes back with its colour already derived so the
 * builder can pre-fill the `Colour | handle` lists instead of asking someone to
 * type them by hand — which is how the existing combos picked up typos.
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams
    const tag = sp.get('tag')?.trim()
    const text = sp.get('q')?.trim()
    if (!tag && !text) return NextResponse.json({ products: [] })

    // Only ACTIVE products: a bundle slot offering a draft colour is a dead end.
    const parts = ['status:active']
    if (tag) parts.push(`tag:${JSON.stringify(tag)}`)
    if (text) parts.push(`title:*${text}*`)
    const query = parts.join(' AND ')

    const client = clientFromEnv()
    const data = await client.graphql<{ products: { nodes: Node[] } }>(
      `query ($q: String!, $first: Int!) {
        products(query: $q, first: $first, sortKey: TITLE) {
          nodes { handle title status productType templateSuffix totalInventory tags featuredImage { url } }
        }
      }`,
      { q: query, first: MAX },
    )

    // A Pick Any parent carries the same style tag as its members, so it comes back
    // in this search. Offering it would let someone build a bundle containing a
    // bundle — and it is always out of stock, since nothing is sold through it.
    const members = data.products.nodes.filter(n => !isBundleParent(n.templateSuffix))

    const products: SourceProduct[] = members.map(n => ({
      handle: n.handle,
      title: n.title,
      colour: colourFromTitle(n.title, n.productType),
      image: n.featuredImage?.url ?? null,
      status: n.status,
      totalInventory: n.totalInventory,
      styleCode: n.tags.find(t => /^SD[A-Z0-9_-]{2,30}$/.test(t)) ?? null,
    }))

    return NextResponse.json({ products })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Search failed' }, { status: 500 })
  }
}
