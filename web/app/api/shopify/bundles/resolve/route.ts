import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'
import type { BundleProduct } from '@/lib/bundles'

export const runtime = 'nodejs'

/** Shopify caps a single `products(query:)` at 250; handles-per-bundle is far below that. */
const MAX_HANDLES = 250

interface ProductNode {
  handle: string
  title: string
  status: string
  totalInventory: number | null
  featuredImage: { url: string } | null
}

/**
 * Resolve the handles stored in a combo_config into real products, so the page can
 * show what a bundle actually contains rather than a list of slugs. Handles that
 * match nothing come back flagged `missing` — those are the ones worth fixing, and
 * the reason this endpoint exists.
 */
export async function GET(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const raw = req.nextUrl.searchParams.get('handles') ?? ''
    const handles = [...new Set(raw.split(',').map(h => h.trim()).filter(Boolean))].slice(0, MAX_HANDLES)
    if (handles.length === 0) return NextResponse.json({ products: [] })

    const client = clientFromEnv()
    // One query for the whole bundle; `handle:` terms OR together.
    const query = handles.map(h => `handle:${JSON.stringify(h)}`).join(' OR ')
    const data = await client.graphql<{ products: { nodes: ProductNode[] } }>(
      `query ($q: String!, $first: Int!) {
        products(query: $q, first: $first) {
          nodes { handle title status totalInventory featuredImage { url } }
        }
      }`,
      { q: query, first: handles.length },
    )

    const found = new Map(data.products.nodes.map(n => [n.handle, n]))
    const products: BundleProduct[] = handles.map(handle => {
      const p = found.get(handle)
      if (!p) return { handle, title: null, image: null, status: null, totalInventory: null, missing: true }
      return {
        handle,
        title: p.title,
        image: p.featuredImage?.url ?? null,
        status: p.status,
        totalInventory: p.totalInventory,
        missing: false,
      }
    })

    return NextResponse.json({ products })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Resolve failed' }, { status: 500 })
  }
}
