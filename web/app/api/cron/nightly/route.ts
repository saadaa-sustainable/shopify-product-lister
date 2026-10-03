import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const maxDuration = 300

/** The nightly job. Vercel Hobby allows one cron a day, so both nightly tasks run from here.
 *
 *  1. size-charts `reapply` — re-runs every chart's stored conditions so a product added today
 *     picks up its size chart without anyone opening the editor. Kiwi used to do this implicitly by
 *     matching at render time; we store the rules instead, so something has to re-run them. It never
 *     assigns a product that already belongs to a different chart.
 *  2. most-loved-tabs `publish` — rebuilds assets/saw-tabs.json from the last 30 days of sales and
 *     current stock, so Top Rated / Best Sellers / Price Drop follow the catalogue instead of a
 *     hand-maintained tag list.
 *  3. discover-map `publish` — rebuilds assets/discover-map.json, the category browser behind
 *     "Discover more" on the lean collection template, so new product types appear by themselves.
 *  4. loox-reviews — writes each product's OWN review rating and count to custom.review_rating /
 *     custom.review_count. Loox groups reviews across a style, so its avg_rating repeats the family
 *     total on every colour; the storefront cards prefer these per-product numbers.
 *  5. subpage-snapshots `publish` — rebuilds assets/saw3-catalog-<source>.json behind every Shop All
 *     gender sub-page, so the 30-day units its category/colour ranking reads do not go stale.
 *
 *  The tasks are independent: one failing must not skip the others, so all run and all report.
 *  Vercel Cron can only issue a GET, so this hands off to the real endpoints with the shared secret.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return NextResponse.json({ error: 'CRON_SECRET is not set' }, { status: 500 })

  const fromVercel = req.headers.get('user-agent')?.includes('vercel-cron')
  const authed = req.headers.get('authorization') === `Bearer ${secret}`
  if (!fromVercel && !authed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  async function run(path: string, action: string) {
    try {
      const r = await fetch(new URL(path, req.url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-cron-key': secret! },
        body: JSON.stringify({ action }),
      })
      return { ok: r.ok, ...(await r.json()) }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }

  // loox-reviews only answers GET (it is its own scheduled-style endpoint), so it is called directly
  async function runGet(path: string) {
    try {
      const r = await fetch(new URL(path, req.url), { headers: { authorization: `Bearer ${secret}` } })
      return { ok: r.ok, ...(await r.json()) }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }

  const [sizeCharts, tabs, discover, reviews, subpages] = await Promise.all([
    run('/api/shopify/size-charts', 'reapply'),
    run('/api/shopify/most-loved-tabs', 'publish'),
    run('/api/shopify/discover-map', 'publish'),
    runGet('/api/cron/loox-reviews'),
    run('/api/shopify/subpage-snapshots', 'publish'),
  ])

  const allOk = sizeCharts.ok && tabs.ok && discover.ok && reviews.ok && subpages.ok
  return NextResponse.json({ ranAt: new Date().toISOString(), sizeCharts, tabs, discover, reviews, subpages }, { status: allOk ? 200 : 502 })
}
