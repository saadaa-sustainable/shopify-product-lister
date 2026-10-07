import { after, NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { validHmac } from '@/lib/shopify-webhook'
import { runSagunGiftCards, SAGUN_PRODUCT_IDS } from '@/lib/sagun-gift-cards'

export const runtime = 'nodejs'
export const maxDuration = 60
export const dynamic = 'force-dynamic'

/** Shopify webhook ORDERS_UPDATED → the Saadaa Sagun card for that one order, right away: tag an order
 *  "Delivered" and its card is made and emailed within seconds; cancel / refund it and the card goes off.
 *
 *  Only Shopify can call it: every request must carry X-Shopify-Hmac-Sha256 signed with the app secret
 *  (SHOPIFY_WEBHOOK_SECRET = the API secret key of the app that owns the webhook subscription). No secret
 *  configured → every call is refused. Even then the payload only picks the order: it is re-read from the
 *  Admin API and every rule runs as in the nightly (program status, ₹0 line, minimum order value,
 *  Delivered tag, ledger lock). Answers at once and works in after(), inside Shopify's 5 s limit; a retried
 *  delivery is harmless (the order is already tagged / claimed). */

const SAGUN_IDS = new Set(SAGUN_PRODUCT_IDS.map(id => id.split('/').pop()))

export async function POST(req: NextRequest) {
  const raw = await req.text()
  if (!validHmac(raw, req.headers.get('x-shopify-hmac-sha256'), process.env.SHOPIFY_WEBHOOK_SECRET))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: { admin_graphql_api_id?: string; line_items?: { product_id?: number | null }[] } | null = null
  try { body = JSON.parse(raw) } catch { /* not JSON: nothing to do */ }
  const orderId = body?.admin_graphql_api_id
  if (!orderId?.startsWith('gid://shopify/Order/')) return NextResponse.json({ ok: true, skipped: 'not an order' })
  if (!body?.line_items?.some(l => SAGUN_IDS.has(String(l.product_id)))) return NextResponse.json({ ok: true, skipped: 'no Sagun line' })

  after(async () => {
    try {
      const r = await runSagunGiftCards(clientFromEnv(), { dry: false, actor: { name: 'Shopify webhook', role: 'system' }, orderId })
      console.log(`[sagun-webhook] ${orderId}: issued ${r.issued.length}, revoked ${r.revoked.length}, held ${r.held.length}${r.errors.length ? `, errors: ${r.errors.join('; ')}` : ''}`)
    } catch (e) {
      console.error(`[sagun-webhook] ${orderId} failed:`, e instanceof Error ? e.message : e)
    }
  })
  return NextResponse.json({ ok: true, queued: orderId })
}
