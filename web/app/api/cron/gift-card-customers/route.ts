import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { isCronRequest } from '@/proxy'
import { syncGiftCardCustomers } from '@/lib/lifetime-gift-cards'

export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

/** Nightly update of the "₹5,000+ customers" tables (lib/lifetime-gift-cards syncGiftCardCustomers): orders updated
 *  since the last sweep → their customers' rows and totals. POST — the nightly job (x-cron-key) or an admin.
 *  Writes the Lister DB only (gift_card_customers, gift_card_customer_orders, jobs.state); reads Shopify. */
export async function POST(req: NextRequest) {
  if (!isCronRequest(req)) {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  try {
    const r = await syncGiftCardCustomers(clientFromEnv())
    return NextResponse.json(r, { status: r.ok ? 200 : 500 })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
