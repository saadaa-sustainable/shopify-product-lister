import { NextResponse } from 'next/server'
import { closeStaleRuns, finishRun, jobEnabled, startRun } from '@/lib/lister-db'
import { sendEmail } from '@/lib/email'
import { readBody, taskBase } from '@/lib/nightly-tasks'

export const runtime = 'nodejs'
export const maxDuration = 300

/** The nightly job. Vercel Hobby allows one cron a day, so every nightly task runs from here.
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
 *  6. broken-inventory `publish` — tags products with half their sizes sold out (but some left)
 *     `broken-inventory`, untags recovered ones, and orders the Broken Inventory collection
 *     goodbye_edition first, best-selling within.
 *  7. sagun-gift-cards — issues the Saadaa Sagun ₹500 gift card on delivered orders that carry the
 *     GoKwik freebie line, and deactivates it on orders cancelled / refunded since (lib/sagun-gift-cards).
 *  8. gift-card-customers — keeps the "₹5,000+ customers" tables (gift_card_customers + orders) current from the
 *     orders updated since the last sweep; 200 s budget, the next night carries on (lib/lifetime-gift-cards).
 * 10. customer-count `publish` — writes shop custom.customer_count (customers with 1+ order) for the storefront's
 *     "X customers" messaging.
 *  9. dhv2-snapshot `publish` — rebuilds the Dhanteras v2 home tabs snapshot (assets/dhv2-home-snap.json +
 *     snippets/dhv2-home-first.liquid) on the published theme (+ running A/B themes), so its ranking and stock are never a day old.
 *     More page snapshots (Diwali Special) join that endpoint's list, not this one.
 * 11. vendor-check `fix` — sets vendor 'Saadaa' on any product that carries another vendor (the old
 *     'सादा / SAADAA' came in through the sheet and duplicates of old products).
 * 12. rfp-swatches `publish` — rewrites the RFP sheet tab SHOPIFY SWATCHES (colour name, swatch hex, photo per active colour)
 *     for the sheet's Gemini Product Specification Dashboard (lib/rfp-swatches).
 * 13. colour-tags `add` — puts the ad link report tag on Non Flash Sale products that lack it (lib/ad-links).
 * 10. ab-copies `sync` — runs after the others: copies each original's per-size stock onto its
 *     A/B test copy (`<handle>-2`, tagged ab-hide). It gets what is left of the time budget.
 *
 *  The tasks are independent: one failing must not skip the others, so all run and all report.
 *  Vercel Cron can only issue a GET, so this hands off to the real endpoints with the shared secret.
 *
 *  Each night is recorded in the Lister DB as one 'nightly' run with a child run per task (no-op
 *  when the DB is not configured); each task gets its child run id as header x-run-id, so the rows it
 *  writes point at that run. Runs left 'running' by an earlier crash are closed first. A failed task
 *  also emails ALERT_TO.
 */
const ALERT_TO = 'devesh@saadaa.in'
const TASK_TIMEOUT_MS = 270_000

type TaskResult = { ok: boolean; error?: string; [k: string]: unknown }

function esc(s: string) {
  return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return NextResponse.json({ error: 'CRON_SECRET is not set' }, { status: 500 })

  const fromVercel = req.headers.get('user-agent')?.includes('vercel-cron')
  const authed = req.headers.get('authorization') === `Bearer ${secret}`
  if (!fromVercel && !authed) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Vercel Cron calls the deployment URL, which sits behind Vercel deployment protection, so
  // task calls built from req.url were bounced before reaching the app. Call the production
  // domain instead (not protected); fall back to req.url locally.
  const base = taskBase(req.url)

  const t0 = Date.now()
  async function call(path: string, init: RequestInit, timeoutMs = TASK_TIMEOUT_MS): Promise<TaskResult> {
    try {
      // abort before the 300 s function limit so the run is always recorded (and alerted)
      const r = await fetch(new URL(path, base), { ...init, signal: AbortSignal.timeout(timeoutMs) })
      return { ok: r.ok, ...(await readBody(r)) }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }
  const runHeader = (runId: string | null): Record<string, string> => (runId ? { 'x-run-id': runId } : {})
  const run = (path: string, action: string, runId: string | null, timeoutMs?: number) => call(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-cron-key': secret!, ...runHeader(runId) },
    body: JSON.stringify({ action }),
  }, timeoutMs)
  // loox-reviews only answers GET (it is its own scheduled-style endpoint), so it is called directly
  const runGet = (path: string, runId: string | null) => call(path, { headers: { authorization: `Bearer ${secret}`, ...runHeader(runId) } })

  const trigger = fromVercel ? 'cron' : 'manual'
  await closeStaleRuns()
  const nightlyId = await startRun('nightly', { trigger })

  async function tracked(jobKey: string, task: (runId: string | null) => Promise<TaskResult>): Promise<TaskResult> {
    if (!(await jobEnabled(`nightly.${jobKey}`))) return { ok: true, skipped: 'switched off (jobs.enabled = false)' }
    const runId = await startRun(`nightly.${jobKey}`, { trigger, parentId: nightlyId })
    const result = await task(runId)
    await finishRun(runId, { status: result.ok ? 'ok' : 'failed', summary: result, error: result.ok ? null : String(result.error ?? 'failed') })
    return result
  }

  const [sizeCharts, tabs, discover, reviews, subpages, brokenInventory, sagunGiftCards, giftCardCustomers, walletSync, dhv2Snapshots, customerCount, unitsSold, vendorCheck, warmPhotos, rfpSwatches, colourTags] = await Promise.all([
    tracked('size_charts', id => run('/api/shopify/size-charts', 'reapply', id)),
    tracked('most_loved_tabs', id => run('/api/shopify/most-loved-tabs', 'publish', id)),
    tracked('discover_map', id => run('/api/shopify/discover-map', 'publish', id)),
    tracked('loox_reviews', id => runGet('/api/cron/loox-reviews', id)),
    tracked('subpages', id => run('/api/shopify/subpage-snapshots', 'publish', id)),
    tracked('broken_inventory', id => run('/api/shopify/broken-inventory', 'publish', id)),
    tracked('sagun_gift_cards', id => run('/api/cron/sagun-gift-cards', 'run', id)),
    tracked('gift_card_customers', id => run('/api/cron/gift-card-customers', 'run', id)),
    tracked('wallet_sync', id => run('/api/cron/wallet-sync', 'run', id)),   // store credit: Shopify history → wallet_lines, balances, pending retries
    tracked('dhv2_snapshots', id => run('/api/shopify/dhv2-snapshot', 'publish', id)),
    tracked('customer_count', id => run('/api/shopify/customer-count', 'publish', id)),
    authed
      ? tracked('units_sold', id => run('/api/shopify/units-sold', 'publish', id))
      : Promise.resolve<TaskResult>({ ok: true, skipped: 'cron bearer authorization required' }),
    tracked('vendor_check', id => run('/api/shopify/vendor-check', 'fix', id)),
    tracked('warm_photos', id => run('/api/shopify/warm-photos', 'run', id)),
    tracked('rfp_swatches', id => run('/api/shopify/rfp-swatches', 'publish', id)),   // Shopify colour swatches → RFP sheet tab SHOPIFY SWATCHES (Gemini spec dashboard)   // first 2 photos of products changed in 48 h: CDN copies built before shoppers arrive
    tracked('colour_tags', id => run('/api/shopify/colour-tags', 'add', id)),   // ad link report tag on new Non Flash Sale products, so each colour has its own Shopify landing page line
  ])
  // After the others (so it copies tonight's settled stock), inside the same abort budget.
  const abStockSync = await tracked('ab_stock_sync', id => run('/api/shopify/ab-copies', 'sync', id, Math.max(1000, TASK_TIMEOUT_MS - (Date.now() - t0))))

  const tasks = { size_charts: sizeCharts, most_loved_tabs: tabs, discover_map: discover, loox_reviews: reviews, subpages, broken_inventory: brokenInventory, sagun_gift_cards: sagunGiftCards, gift_card_customers: giftCardCustomers, wallet_sync: walletSync, dhv2_snapshots: dhv2Snapshots, customer_count: customerCount, units_sold: unitsSold, vendor_check: vendorCheck, warm_photos: warmPhotos, rfp_swatches: rfpSwatches, ab_stock_sync: abStockSync, colour_tags: colourTags }
  const failed = Object.entries(tasks).filter(([, r]) => !r.ok)
  const allOk = failed.length === 0
  await finishRun(nightlyId, {
    status: allOk ? 'ok' : 'failed',
    summary: Object.fromEntries(Object.entries(tasks).map(([k, r]) => [k, r.ok])),
    error: allOk ? null : `failed: ${failed.map(([k]) => k).join(', ')}`,
  })
  if (!allOk) {
    const sent = await sendEmail(
      `Nightly job: ${failed.length} task(s) failed`,
      'Nightly job failure',
      failed.map(([k, r]) => ({ label: k, value: esc(String(r.error ?? 'failed').slice(0, 500)) })),
      nightlyId ? `Run id: ${nightlyId}` : undefined,
      ALERT_TO,
    )
    if (!sent) console.error('[nightly] failure alert email was not sent (GOOGLE_APPS_SCRIPT_EMAIL_URL unset or send failed)')
  }
  return NextResponse.json({ ranAt: new Date().toISOString(), sizeCharts, tabs, discover, reviews, subpages, brokenInventory, sagunGiftCards, giftCardCustomers, dhv2Snapshots, customerCount, unitsSold, vendorCheck, warmPhotos, abStockSync, colourTags }, { status: allOk ? 200 : 502 })
}
