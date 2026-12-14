import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { checkSwatchOrder } from '@/lib/swatch-job'
import { SWATCH_SHEET_URL } from '@/lib/swatch-sheet'
import { liveSwatchWritesEnabled, swatchTimeline } from '@/lib/swatch-timeline'

export const runtime = 'nodejs'
export const maxDuration = 300
const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  }
  const params = new URL(request.url).searchParams
  const check = params.getAll('check')
  if (check.length) {
    if (user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers })
    if (check.length !== 1 || check[0] !== '1' || params.has('before')) {
      return NextResponse.json({ error: 'Invalid check mode' }, { status: 400, headers })
    }
    if (request.headers.get('sec-fetch-site') === 'cross-site') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers })
    }
    if (liveSwatchWritesEnabled()) {
      return NextResponse.json({ error: 'Switch to Preview before checking', liveEnabled: true }, { status: 409, headers })
    }
    const result = await checkSwatchOrder()
    return NextResponse.json({ ...result, liveEnabled: false }, { status: result.status === 'failed' ? 500 : 200, headers })
  }
  const cursor = params.get('before')
  if (cursor && (!/^\d{4}-\d{2}-\d{2}T/.test(cursor) || !Number.isFinite(Date.parse(cursor)))) {
    return NextResponse.json({ error: 'Invalid history cursor' }, { status: 400, headers })
  }
  try {
    return NextResponse.json({
      ...await swatchTimeline(cursor ? new Date(cursor).toISOString() : undefined), sheetUrl: SWATCH_SHEET_URL, liveEnabled: liveSwatchWritesEnabled(), canCheck: user.role === 'admin',
    }, { headers })
  } catch {
    return NextResponse.json({ error: 'Swatch timeline unavailable' }, { status: 503, headers })
  }
}
