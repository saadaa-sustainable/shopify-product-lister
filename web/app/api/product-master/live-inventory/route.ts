import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

interface LiveInv {
  products: { edges: { node: { variants: { edges: { node: { sku: string | null; inventoryQuantity: number | null } }[] } } }[] }
}

const QUERY = `
  query LiveInv($q: String!) {
    products(first: 50, query: $q) {
      edges { node { variants(first: 100) { edges { node { sku inventoryQuantity } } } } }
    }
  }
`

/**
 * Live SKU inventory for one product code, straight from Shopify (not the
 * DAM's cron-synced copy). Same query the DAM's edge function runs: products
 * tagged with the style code, variant SKU → inventoryQuantity. Any failure
 * answers with an empty map — callers keep showing the stored quantities.
 */
export async function GET(req: NextRequest) {
  if (!await getSessionUser()) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const code = (req.nextUrl.searchParams.get('code') ?? '').trim()
  if (!/^[A-Z0-9]{3,10}$/.test(code)) return NextResponse.json({ error: 'invalid code' }, { status: 400 })
  try {
    const data = await clientFromEnv().graphql<LiveInv>(QUERY, { q: `tag:${code}` })
    const skus: Record<string, number> = {}
    for (const { node } of data.products?.edges ?? []) {
      for (const { node: v } of node.variants?.edges ?? []) {
        const sku = (v.sku ?? '').trim()
        if (sku) skus[sku] = v.inventoryQuantity ?? 0
      }
    }
    return NextResponse.json({ success: true, skus })
  } catch {
    return NextResponse.json({ success: false, skus: {} })
  }
}
