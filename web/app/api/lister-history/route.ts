import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'
import { isHistoryArea, readListerHistory } from '@/lib/lister-history'

export const runtime = 'nodejs'

/** GET ?area=collections[&subject=<gid>] → that page's change history, newest first. */
export async function GET(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  const area = req.nextUrl.searchParams.get('area')
  if (!isHistoryArea(area)) return NextResponse.json({ error: 'Unknown history area' }, { status: 400 })
  try {
    const entries = await readListerHistory(clientFromEnv(), area, req.nextUrl.searchParams.get('subject'))
    return NextResponse.json({ entries }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not load history' }, { status: 500 })
  }
}
