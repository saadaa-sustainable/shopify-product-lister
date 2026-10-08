import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { rangeParams } from '@/lib/date-range'
import { lifetimeFilters, todayIST } from '@/lib/giftcards-format'
import { lifetimeCount, loadLifetimePage } from '@/lib/lifetime-gift-cards'

export const runtime = 'nodejs'
export const maxDuration = 30
export const dynamic = 'force-dynamic'

/** "₹5,000+ customers" on /giftcards (lib/lifetime-gift-cards): GET ?spend=5000|10000&orders=any|3&fresh=0|1
 *  &from=YYYY-MM-DD&to=YYYY-MM-DD (IST days, optional: spend and orders of that period) &after=<cursor> → one page
 *  of 50; ?count=1 → { total } only (the tab count). Admins only.
 *  Read-only: nothing is written to Shopify or the DB. */
export async function GET(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const sp = req.nextUrl.searchParams
  const f = lifetimeFilters(sp)
  if (!f) return NextResponse.json({ error: 'Unknown filter value' }, { status: 400 })
  const range = rangeParams(sp, todayIST(new Date()))
  if (!range) return NextResponse.json({ error: 'from / to must be YYYY-MM-DD days, from on or before to, not after today' }, { status: 400 })
  const after = sp.get('after')
  if (after !== null && !/^[A-Za-z0-9+/=_-]{1,512}$/.test(after)) return NextResponse.json({ error: 'Bad cursor' }, { status: 400 })
  try {
    const client = clientFromEnv()
    if (sp.get('count') === '1') return NextResponse.json({ total: await lifetimeCount(client, f, range) })
    return NextResponse.json(await loadLifetimePage(client, f, range, after))
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
