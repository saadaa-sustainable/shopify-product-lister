import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { runDamCheck, writeWebsiteMediaMode } from '@/lib/website-media'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Admin only: switch the daily check between Ask me first / Automatic, or run it now (on the DAM).
export async function POST(req: Request) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') return NextResponse.json({ error: 'Only admins can change the daily check' }, { status: 403 })
  const body = (await req.json().catch(() => ({}))) as { action?: string; mode?: string }
  try {
    if (body.action === 'mode' && (body.mode === 'automatic' || body.mode === 'ask')) {
      await writeWebsiteMediaMode(body.mode, user.name)
      return NextResponse.json({ ok: true })
    }
    if (body.action === 'run') return NextResponse.json({ ok: true, ...(await runDamCheck()) })
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 })
  }
}
