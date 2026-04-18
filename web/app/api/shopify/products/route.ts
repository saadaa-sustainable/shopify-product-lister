import { NextRequest, NextResponse } from 'next/server'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const store   = process.env.SHOPIFY_STORE
  const token   = process.env.SHOPIFY_ACCESS_TOKEN
  const version = process.env.SHOPIFY_API_VERSION ?? '2025-10'

  if (!store || !token) {
    return NextResponse.json({ error: 'Shopify not configured' }, { status: 500 })
  }

  const q = req.nextUrl.searchParams.get('q') ?? ''
  const query = q
    ? `query ProductSearch($q: String!) { products(first: 24, query: $q) { edges { node { id title handle featuredImage { url } } } } }`
    : `{ products(first: 24, sortKey: UPDATED_AT, reverse: true) { edges { node { id title handle featuredImage { url } } } } }`

  const body = q
    ? JSON.stringify({ query, variables: { q: `title:*${q}*` } })
    : JSON.stringify({ query })

  const res = await fetch(`https://${store}/admin/api/${version}/graphql.json`, {
    method: 'POST',
    headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
    body,
  })

  const json = await res.json()
  const products = (json.data?.products?.edges ?? []).map((e: { node: { id: string; title: string; handle: string; featuredImage?: { url: string } } }) => ({
    id: e.node.id.replace('gid://shopify/Product/', ''),
    gid: e.node.id,
    title: e.node.title,
    handle: e.node.handle,
    image: e.node.featuredImage?.url ?? null,
  }))

  return NextResponse.json({ products })
}
