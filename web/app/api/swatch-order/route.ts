import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { SWATCH_SHEET_URL } from '@/lib/swatch-sheet'
import { liveSwatchWritesEnabled, swatchTimeline } from '@/lib/swatch-timeline'

export const runtime = 'nodejs'
const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers })
  }
  const cursor = new URL(request.url).searchParams.get('before')
  if (cursor && (!/^\d{4}-\d{2}-\d{2}T/.test(cursor) || !Number.isFinite(Date.parse(cursor)))) {
    return NextResponse.json({ error: 'Invalid history cursor' }, { status: 400, headers })
  }
  try {
    return NextResponse.json({
      ...await swatchTimeline(cursor ? new Date(cursor).toISOString() : undefined), sheetUrl: SWATCH_SHEET_URL, liveEnabled: liveSwatchWritesEnabled(),
    }, { headers })
  } catch {
    return NextResponse.json({ error: 'Swatch timeline unavailable' }, { status: 503, headers })
  }
}
