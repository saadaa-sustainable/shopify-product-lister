import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

const NAMESPACE = 'custom'
const KEY_PRICE = 'prelaunch_price'
const KEY_COMPARE = 'prelaunch_compare_at'
const BATCH = 25 // metafieldsSet caps at 25 inputs per call

interface TaggedProduct {
  id: string
  title: string
  handle: string
  status: string
  image: string | null
  totalInventory: number
  price: string | null
  compareAt: string | null
  prelaunchPrice: string | null
  prelaunchCompare: string | null
}

async function fetchTagged(client: ShopifyClient, tag: string): Promise<TaggedProduct[]> {
  const out: TaggedProduct[] = []
  let cursor: string | null = null
  const query = `
    query($q: String!, $cursor: String) {
      products(first: 100, after: $cursor, query: $q) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id title handle status totalInventory
          featuredImage { url(transform: { maxWidth: 120, maxHeight: 160 }) }
          priceRangeV2 { minVariantPrice { amount } }
          compareAtPriceRange { maxVariantCompareAtPrice { amount } }
          pl: metafield(namespace: "${NAMESPACE}", key: "${KEY_PRICE}") { value }
          pc: metafield(namespace: "${NAMESPACE}", key: "${KEY_COMPARE}") { value }
        }
      }
    }`
  type Page = {
    products: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null }
      nodes: {
        id: string; title: string; handle: string; status: string; totalInventory: number
        featuredImage: { url: string } | null
        priceRangeV2: { minVariantPrice: { amount: string } } | null
        compareAtPriceRange: { maxVariantCompareAtPrice: { amount: string } } | null
        pl: { value: string } | null
        pc: { value: string } | null
      }[]
    }
  }
  do {
    const data: Page = await client.graphql<Page>(query, { q: `tag:${tag}`, cursor })
    for (const n of data.products.nodes) {
      out.push({
        id: n.id,
        title: n.title,
        handle: n.handle,
        status: n.status,
        image: n.featuredImage?.url ?? null,
        totalInventory: n.totalInventory ?? 0,
        price: n.priceRangeV2?.minVariantPrice?.amount ?? null,
        compareAt: n.compareAtPriceRange?.maxVariantCompareAtPrice?.amount ?? null,
        prelaunchPrice: n.pl?.value ?? null,
        prelaunchCompare: n.pc?.value ?? null,
      })
    }
    cursor = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null
  } while (cursor)
  return out
}

// GET ?tag=SMCHS — preview products carrying the tag with any current pre-launch values
export async function GET(req: NextRequest) {
  try {
    const tag = req.nextUrl.searchParams.get('tag')?.trim()
    if (!tag) return NextResponse.json({ error: 'tag is required' }, { status: 400 })
    const products = await fetchTagged(clientFromEnv(), tag)
    return NextResponse.json({ tag, count: products.length, products })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Preview failed' }, { status: 500 })
  }
}

interface Body {
  action: 'apply' | 'clear'
  tag: string
  price?: string
  compareAt?: string
}

// POST { action: 'apply', tag, price, compareAt } — write both metafields to every tagged product
// POST { action: 'clear', tag } — delete both metafields from every tagged product
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body
    const tag = body.tag?.trim()
    if (!tag) return NextResponse.json({ error: 'tag is required' }, { status: 400 })
    if (body.action === 'apply') {
      const price = Number(body.price)
      const compareAt = Number(body.compareAt)
      if (!Number.isFinite(price) || price <= 0) {
        return NextResponse.json({ error: 'price must be a positive number' }, { status: 400 })
      }
      if (body.compareAt !== undefined && body.compareAt !== '' && (!Number.isFinite(compareAt) || compareAt <= price)) {
        return NextResponse.json({ error: 'compare-at must be greater than price' }, { status: 400 })
      }
    }

    const client = clientFromEnv()
    const products = await fetchTagged(client, tag)
    if (!products.length) return NextResponse.json({ error: `No products carry tag "${tag}"` }, { status: 404 })

    const errors: string[] = []
    if (body.action === 'apply') {
      const inputs = products.flatMap(p => {
        const rows = [{ ownerId: p.id, namespace: NAMESPACE, key: KEY_PRICE, type: 'number_decimal', value: String(Number(body.price)) }]
        if (body.compareAt !== undefined && body.compareAt !== '') {
          rows.push({ ownerId: p.id, namespace: NAMESPACE, key: KEY_COMPARE, type: 'number_decimal', value: String(Number(body.compareAt)) })
        }
        return rows
      })
      const MUT = `
        mutation($metafields: [MetafieldsSetInput!]!) {
          metafieldsSet(metafields: $metafields) { userErrors { field message } }
        }`
      for (let i = 0; i < inputs.length; i += BATCH) {
        const r = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(MUT, { metafields: inputs.slice(i, i + BATCH) })
        errors.push(...r.metafieldsSet.userErrors.map(u => u.message))
      }
    } else if (body.action === 'clear') {
      const ids = products.flatMap(p => [
        { ownerId: p.id, namespace: NAMESPACE, key: KEY_PRICE },
        { ownerId: p.id, namespace: NAMESPACE, key: KEY_COMPARE },
      ])
      const MUT = `
        mutation($metafields: [MetafieldIdentifierInput!]!) {
          metafieldsDelete(metafields: $metafields) { userErrors { field message } }
        }`
      for (let i = 0; i < ids.length; i += BATCH) {
        const r = await client.graphql<{ metafieldsDelete: { userErrors: { message: string }[] } }>(MUT, { metafields: ids.slice(i, i + BATCH) })
        errors.push(...r.metafieldsDelete.userErrors.map(u => u.message))
      }
    } else {
      return NextResponse.json({ error: 'action must be apply or clear' }, { status: 400 })
    }

    if (errors.length) return NextResponse.json({ error: errors.join('; ') }, { status: 400 })

    const caller = await getSessionUser()
    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      body.action === 'apply' ? 'Pre-Launch Pricing Applied' : 'Pre-Launch Pricing Cleared',
      body.action === 'apply'
        ? `tag "${tag}" — ${products.length} product(s) → display price ₹${body.price}${body.compareAt ? `, compare-at ₹${body.compareAt}` : ''}`
        : `tag "${tag}" — pre-launch price removed from ${products.length} product(s)`,
    )
    return NextResponse.json({ ok: true, count: products.length })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Operation failed' }, { status: 500 })
  }
}
