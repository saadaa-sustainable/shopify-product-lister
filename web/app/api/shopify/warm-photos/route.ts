import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { warmUrls } from '@/lib/warm-photos'

export const runtime = 'nodejs'
export const maxDuration = 300

// The nightly runs ab_stock_sync after this task, inside the same 270 s. Warming took 43–252 s for the same
// ~1,750 photos, and on slow nights left the stock sync too little time, so it stops early instead.
const WARM_BUDGET_MS = 180_000

/** Warm the CDN copies of the first two photos (the ones a product page shows first) of every ACTIVE product
 *  updated in the last `hours` (default 48), whoever added the photos (Lister, Shopify admin, apps).
 *  POST { action: 'run', hours?: number }   — the nightly job's action. Reads only; writes nothing to Shopify. */
export async function POST(req: Request) {
  const cronKey = req.headers.get('x-cron-key')
  const isCron = !!process.env.CRON_SECRET && cronKey === process.env.CRON_SECRET
  if (!(await getSessionUser()) && !isCron) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = (await req.json().catch(() => ({}))) as { hours?: unknown }
  const hours = typeof body.hours === 'number' && body.hours > 0 ? body.hours : 48
  try {
    const client = clientFromEnv()
    const since = new Date(Date.now() - hours * 3600e3).toISOString()
    type Page = { products: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: { media: { nodes: { image?: { url: string } | null }[] } }[] } }
    const urls: string[] = []
    let after: string | null = null
    for (;;) {
      const d: Page = await client.graphql<Page>(
        `query($after: String, $q: String) { products(first: 250, after: $after, query: $q) { pageInfo { hasNextPage endCursor }
           nodes { media(first: 2) { nodes { ... on MediaImage { image { url } } } } } } }`,
        { after, q: `status:active updated_at:>'${since}'` },
      )
      for (const p of d.products.nodes) for (const m of p.media.nodes) if (m.image?.url) urls.push(m.image.url)
      if (!d.products.pageInfo.hasNextPage) break
      after = d.products.pageInfo.endCursor
    }
    const { ok, failed, skipped } = await warmUrls(urls, undefined, WARM_BUDGET_MS)
    return NextResponse.json({ hours, photos: urls.length, warmed: ok, failed, skipped }, { status: failed > ok ? 500 : 200 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
