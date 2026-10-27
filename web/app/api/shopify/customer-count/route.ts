import { NextResponse } from 'next/server'
import { clientFromEnv, retryShopify5xx } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { runIdFrom } from '@/lib/nightly-tasks'

export const runtime = 'nodejs'
export const maxDuration = 60

/** Daily customer count for the storefront's "X customers" messaging (header strip, ticker, cart, offer
 *  banner, stats strips). Customers = Shopify customers with at least one order (customer segment
 *  "number_of_orders > 0"), written to the shop metafield custom.customer_count (number_integer).
 *  The theme formats it (9,63,784+ / 9.6 Lakh+) and falls back to its old text when the metafield is empty.
 *
 *  POST { action: 'preview' }   read the count, write nothing
 *  POST { action: 'publish' }   read the count and write the metafield (the nightly job's action)
 *  A count lower than the stored one is still written (deleted customers), but a drop over 10% is refused
 *  as a likely bad read, so one odd night never shows a wrong number site-wide. */
export async function POST(req: Request) {
  const cronKey = req.headers.get('x-cron-key')
  const isCron = !!process.env.CRON_SECRET && cronKey === process.env.CRON_SECRET
  const sessionUser = await getSessionUser()
  if (!sessionUser && !isCron) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const user = sessionUser ?? { name: 'Nightly job', role: 'system' }
  const runId = runIdFrom(req)
  const body = (await req.json().catch(() => ({}))) as { action?: unknown }
  const action = body.action === 'preview' ? 'preview' : 'publish'

  try {
    const client = clientFromEnv()
    const d = await client.graphql<{ shop: { id: string; metafield: { value: string } | null }; buyers: { totalCount: number } }>(
      `{ shop { id metafield(namespace: "custom", key: "customer_count") { value } }
         buyers: customerSegmentMembers(first: 1, query: "number_of_orders > 0") { totalCount } }`,
    )
    const count = d.buyers.totalCount
    const before = d.shop.metafield ? Number(d.shop.metafield.value) : null
    if (!(count > 0)) throw new Error(`customer count read as ${count}`)
    if (before && count < before * 0.9) throw new Error(`count ${count} is over 10% below the stored ${before}; not written`)
    if (action === 'publish' && count !== before) {
      const m = await retryShopify5xx(() => client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
        `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
        { m: [{ ownerId: d.shop.id, namespace: 'custom', key: 'customer_count', type: 'number_integer', value: String(count) }] },
      ))
      if (m.metafieldsSet.userErrors.length) throw new Error(m.metafieldsSet.userErrors.map(e => e.message).join('; '))
      await logChange(user.name, user.role, 'Customer count updated', `shop custom.customer_count ${before ?? '—'} → ${count}`, { runId })
    }
    return NextResponse.json({ ok: true, action, before, count, changed: count !== before })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
