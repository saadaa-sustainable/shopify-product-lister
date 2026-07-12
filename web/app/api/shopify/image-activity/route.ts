import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { readImageActivity } from '@/lib/activity-log'

export const runtime = 'nodejs'

// Image activity timeline — same access as the graphic page (admin + graphic).
export async function GET() {
  const caller = await getSessionUser()
  if (!caller) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!['admin', 'graphic'].includes(caller.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // readImageActivity returns [] when Sheets is unconfigured or the tab is missing.
  const events = await readImageActivity(200)
  return NextResponse.json({ events })
}
