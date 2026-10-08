import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { loadSagunOrder } from '@/lib/giftcards'

export const runtime = 'nodejs'
export const maxDuration = 30
export const dynamic = 'force-dynamic'

/** One Saadaa Sagun order end to end for the /giftcards drawer (lib/giftcards loadSagunOrder): items with
 *  photos, payment, the gift card and a timeline of Shopify order events + Lister gift_card_events.
 *  GET ?id=<order gid or numeric id>; admins only. Read-only: nothing is written to Shopify or the DB. */
export async function GET(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const m = /^(?:gid:\/\/shopify\/Order\/)?(\d{1,20})$/.exec(req.nextUrl.searchParams.get('id') ?? '')
  if (!m) return NextResponse.json({ error: 'id must be an order gid or numeric id' }, { status: 400 })
  try {
    const order = await loadSagunOrder(clientFromEnv(), `gid://shopify/Order/${m[1]}`)
    if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    return NextResponse.json(order)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
