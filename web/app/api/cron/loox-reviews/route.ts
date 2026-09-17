import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

/**
 * Nightly refresh of each product's OWN review rating and count.
 *
 * Loox groups reviews across a style, so its avg_rating / num_reviews repeat the family total on every
 * colour (4.8 / 17,383 on all thirteen cotton trousers). Its API answers per product, so this writes the
 * real numbers to custom.review_rating / custom.review_count, which the collection card prefers over the
 * grouped values.
 *
 * Schedule lives in vercel.json. Vercel signs cron requests with CRON_SECRET; any other caller is refused.
 */

const LOOX_API = 'https://api.loox.io/api/v1/store'
const UA = 'saadaa-lister-cron'
const CONCURRENCY = 5          // Loox rate limits at 429; five in flight stays under it
const SAMPLE = 100             // newest reviews used for the average; the count is the API's own total

type Product = { id: string; title: string }
type Stats = { rating: number; count: number } | null

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

async function allProducts(client: ReturnType<typeof clientFromEnv>): Promise<Product[]> {
  const out: Product[] = []
  let after: string | null = null
  type Page = { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: Product[] } }
  for (;;) {
    const d: Page = await client.graphql<Page>(
      `query($a: String) { products(first: 250, after: $a, query: "status:active") {
         pageInfo { hasNextPage endCursor } nodes { id title } } }`, { a: after })
    out.push(...d.products.nodes)
    if (!d.products.pageInfo.hasNextPage) return out
    after = d.products.pageInfo.endCursor
  }
}

async function looxStats(storeId: string, key: string, gid: string): Promise<Stats> {
  const pid = gid.split('/').pop()
  const url = `${LOOX_API}/${storeId}/product-reviews?product_id=${pid}&page=1&limit=${SAMPLE}`
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { 'X-Api-Secret-Key': key, Accept: 'application/json', 'User-Agent': UA } })
    if (res.status === 429) { await sleep(2000 * (attempt + 1)); continue }
    if (!res.ok) return null
    const body = await res.json() as { reviews?: { rating?: number }[]; pagination?: { total?: number } }
    const scores = (body.reviews ?? []).map(r => Number(r.rating)).filter(n => n > 0)
    if (!scores.length) return null
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length
    return { rating: Math.round(avg * 10) / 10, count: body.pagination?.total ?? scores.length }
  }
  return null
}

/** run `work` over `items`, `limit` at a time */
async function pool<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++
      if (i >= items.length) return
      out[i] = await work(items[i])
    }
  }))
  return out
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }
  const looxKey = process.env.LOOX_API_KEY
  const looxStore = process.env.LOOX_STORE_ID
  if (!looxKey || !looxStore) {
    return NextResponse.json({ error: 'LOOX_API_KEY and LOOX_STORE_ID must be set' }, { status: 500 })
  }

  const started = Date.now()
  const client = clientFromEnv()
  const products = await allProducts(client)
  const stats = await pool(products, CONCURRENCY, p => looxStats(looxStore, looxKey, p.id).catch(() => null))

  const metafields: { ownerId: string; namespace: string; key: string; type: string; value: string }[] = []
  let withReviews = 0
  products.forEach((p, i) => {
    const s = stats[i]
    if (!s) return
    withReviews++
    metafields.push(
      { ownerId: p.id, namespace: 'custom', key: 'review_rating', type: 'number_decimal', value: String(s.rating) },
      { ownerId: p.id, namespace: 'custom', key: 'review_count', type: 'number_integer', value: String(s.count) },
    )
  })

  // metafieldsSet takes 25 per call; 24 keeps whole products together
  const errors: unknown[] = []
  for (let i = 0; i < metafields.length; i += 24) {
    const d = await client.graphql<{ metafieldsSet: { userErrors: unknown[] } }>(
      `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { field message } } }`,
      { m: metafields.slice(i, i + 24) })
    if (d.metafieldsSet.userErrors?.length) errors.push(...d.metafieldsSet.userErrors)
  }

  return NextResponse.json({
    ok: errors.length === 0,
    products: products.length,
    withReviews,
    withoutReviews: products.length - withReviews,
    metafieldsWritten: metafields.length,
    errors: errors.slice(0, 5),
    seconds: Math.round((Date.now() - started) / 1000),
  })
}
