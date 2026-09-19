import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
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
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Sign in to view bundle products.' }, { status: 401 })
  if (user.role !== 'admin' && user.role !== 'uploader') return NextResponse.json({ error: 'You cannot view bundle products.' }, { status: 403 })
  try {
    const sp = req.nextUrl.searchParams
    const tag = sp.get('tag')?.trim()
    const text = sp.get('q')?.trim()
    if (!tag && !text) return NextResponse.json({ products: [] })
    if (tag && !/^[A-Z0-9_-]{2,32}$/i.test(tag)) return NextResponse.json({ error: 'Enter a valid family tag.' }, { status: 400 })
    if (text && (text.length > 100 || text.split(/\s+/).length > 8)) return NextResponse.json({ error: 'Search must be 100 characters or fewer and at most 8 words.' }, { status: 400 })

    // Only ACTIVE products: a bundle slot offering a draft colour is a dead end.
    const escapeSearchValue = (value: string) => value.replace(/[\\:()"*]/g, '\\$&')
    const parts = ['status:active']
    if (tag) parts.push(`tag:"${escapeSearchValue(tag)}"`)
    if (text) parts.push(`(${text.split(/\s+/).map(word => `title:*${escapeSearchValue(word)}*`).join(' AND ')})`)
    const query = parts.join(' AND ')

    const client = clientFromEnv()
    const data = await client.graphql<{ products: { pageInfo: { hasNextPage: boolean }; nodes: Node[] } }>(
      `query ($q: String!, $first: Int!) {
        products(query: $q, first: $first, sortKey: TITLE) {
          pageInfo { hasNextPage }
          nodes { handle title status productType templateSuffix totalInventory tags featuredImage { url } }
        }
      }`,
      { q: query, first: MAX },
    )

    // A Pick Any parent carries the same style tag as its members, so it comes back
    // in this search. Offering it would let someone build a bundle containing a
    // bundle — and it is always out of stock, since nothing is sold through it.
    const members = data.products.nodes.filter(n => n.status === 'ACTIVE' && !isBundleParent(n.templateSuffix))

    const products: SourceProduct[] = members.map(n => ({
      handle: n.handle,
      title: n.title,
      colour: colourFromTitle(n.title, n.productType),
      image: n.featuredImage?.url ?? null,
      status: n.status,
      totalInventory: n.totalInventory,
      styleCode: n.tags.find(t => /^SD[A-Z0-9_-]{2,30}$/.test(t)) ?? null,
    }))

    return NextResponse.json({ products, incomplete: data.products.pageInfo.hasNextPage })
  } catch {
    return NextResponse.json({ error: 'Could not load bundle products. Retry.' }, { status: 502 })
  }
}
