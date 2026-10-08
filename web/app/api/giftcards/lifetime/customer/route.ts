import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { loadLifetimeCustomer } from '@/lib/lifetime-gift-cards'

export const runtime = 'nodejs'
export const maxDuration = 30
export const dynamic = 'force-dynamic'

/** One customer's orders for the "₹5,000+ customers" drawer on /giftcards. GET ?id=<customer gid or numeric id>;
 *  admins only. Read-only; never reads the customer's email or phone. */
export async function GET(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const m = /^(?:gid:\/\/shopify\/Customer\/)?(\d{1,20})$/.exec(req.nextUrl.searchParams.get('id') ?? '')
  if (!m) return NextResponse.json({ error: 'id must be a customer gid or numeric id' }, { status: 400 })
  try {
    const c = await loadLifetimeCustomer(clientFromEnv(), m[1])
    if (!c) return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    return NextResponse.json(c)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
