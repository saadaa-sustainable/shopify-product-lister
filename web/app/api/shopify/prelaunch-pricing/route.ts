import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

const NAMESPACE = 'custom'
const KEY_PRICE = 'prelaunch_price'
const KEY_COMPARE = 'prelaunch_compare_at'
const BATCH = 25 // metafieldsSet caps at 25 inputs per call
const HISTORY_KEY = 'prelaunch_history' // shop-level json metafield, newest first, capped

export interface HistoryEntry {
  ts: string
  user: string
  action: 'apply' | 'clear'
  tag: string
  price?: string
  compareAt?: string
  count: number
}

async function readHistory(client: ShopifyClient): Promise<{ shopId: string; history: HistoryEntry[] }> {
  const d = await client.graphql<{ shop: { id: string; mf: { value: string } | null } }>(
    `{ shop { id mf: metafield(namespace: "${NAMESPACE}", key: "${HISTORY_KEY}") { value } } }`)
  let history: HistoryEntry[] = []
  try { history = d.shop.mf ? JSON.parse(d.shop.mf.value) : [] } catch { history = [] }
  return { shopId: d.shop.id, history }
}

async function appendHistory(client: ShopifyClient, entry: HistoryEntry): Promise<HistoryEntry[]> {
  const { shopId, history } = await readHistory(client)
  const next = [entry, ...history].slice(0, 100)
  await client.graphql(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: shopId, namespace: NAMESPACE, key: HISTORY_KEY, type: 'json', value: JSON.stringify(next) }] })
  return next
}

function activeTags(history: HistoryEntry[]): HistoryEntry[] {
  const seen = new Set<string>()
  const out: HistoryEntry[] = []
  for (const h of history) {
    if (seen.has(h.tag)) continue
    seen.add(h.tag)
    if (h.action === 'apply') out.push(h)
  }
  return out
}

interface TaggedProduct {
  id: string
  title: string
  handle: string
  status: string
  productType: string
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
          id title handle status productType totalInventory
          featuredImage { url(transform: { maxWidth: 480, maxHeight: 640 }) }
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
        id: string; title: string; handle: string; status: string; productType: string; totalInventory: number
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
        productType: n.productType ?? '',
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

// GET ?history=1 — apply/clear history + currently active tags
// GET ?tag=SMCHS — preview products carrying the tag with any current pre-launch values
export async function GET(req: NextRequest) {
  try {
    if (req.nextUrl.searchParams.get('history')) {
      const { history } = await readHistory(clientFromEnv())
      return NextResponse.json({ history, active: activeTags(history) })
    }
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
  force?: boolean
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

    // Duplicate guard: refuse an apply that would rewrite the same values already live.
    if (body.action === 'apply' && !body.force) {
      const same = products.filter(p =>
        p.prelaunchPrice != null && Number(p.prelaunchPrice) === Number(body.price)
        && Number(p.prelaunchCompare ?? 0) === Number(body.compareAt || 0))
      if (same.length === products.length) {
        return NextResponse.json({
          error: `"${tag}" already has this pre-launch price live on all ${products.length} product(s) — nothing to apply. Restore real price first, or change the price.`,
          alreadyApplied: true,
        }, { status: 409 })
      }
      const other = products.filter(p => p.prelaunchPrice != null && Number(p.prelaunchPrice) !== Number(body.price))
      if (other.length) {
        return NextResponse.json({
          error: `"${tag}" already runs a different pre-launch price (₹${other[0].prelaunchPrice}) on ${other.length} product(s). Restore real price first, or re-send with force to overwrite.`,
          conflict: true,
        }, { status: 409 })
      }
    }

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
    const entry: HistoryEntry = {
      ts: new Date().toISOString(),
      user: caller?.name ?? 'Unknown',
      action: body.action,
      tag,
      price: body.action === 'apply' ? String(Number(body.price)) : undefined,
      compareAt: body.action === 'apply' && body.compareAt ? String(Number(body.compareAt)) : undefined,
      count: products.length,
    }
    let history: HistoryEntry[] = []
    try { history = await appendHistory(client, entry) } catch { /* history is best-effort */ }
    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      body.action === 'apply' ? 'Pre-Launch Pricing Applied' : 'Pre-Launch Pricing Cleared',
      body.action === 'apply'
        ? `tag "${tag}" — ${products.length} product(s) → display price ₹${body.price}${body.compareAt ? `, compare-at ₹${body.compareAt}` : ''}`
        : `tag "${tag}" — pre-launch price removed from ${products.length} product(s)`,
    )
    return NextResponse.json({ ok: true, count: products.length, history, active: activeTags(history) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Operation failed' }, { status: 500 })
  }
}
