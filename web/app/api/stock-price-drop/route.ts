import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'
import { applyNow, readState, runDaily, setMode, sheetUrl } from '@/lib/stock-price-drop-job'

export const runtime = 'nodejs'
export const maxDuration = 300

const canSee = (role?: string) => role === 'admin' || role === 'uploader'

export async function GET() {
  const user = await getSessionUser()
  if (!user || !canSee(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const s = await readState()
  return NextResponse.json({ mode: s.mode, plan: s.plan ?? null, lastApply: s.lastApply ?? null, sheet: s.sheet ?? null, history: s.history, sheetUrl: sheetUrl(), canApply: user.role === 'admin' })
}

/** { action: 'rebuild' } any viewer, builds the list only, never changes prices · { action: 'apply' } admin only (changes live prices) · { action: 'mode', mode } admin only */
export async function POST(req: Request) {
  const user = await getSessionUser()
  if (!user || !canSee(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({})) as { action?: string; mode?: string }
  try {
    if (body.action === 'rebuild') {
      const r = await runDaily(clientFromEnv(), 'manual', { previewOnly: true, by: user.name || user.email || 'Rebuild' })
      return NextResponse.json({ ok: true, mode: r.mode, applied: 0, cut: r.plan.cut, restore: r.plan.restore })
    }
    if (user.role !== 'admin') return NextResponse.json({ error: 'Only an admin can change prices or the mode' }, { status: 403 })
    if (body.action === 'apply') {
      const { results } = await applyNow(clientFromEnv(), user.name || user.email || 'admin', user.role, 'manual')
      return NextResponse.json({ ok: true, applied: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length })
    }
    if (body.action === 'mode' && (body.mode === 'auto' || body.mode === 'preview')) {
      await setMode(body.mode, user.name || user.email || 'admin')
      return NextResponse.json({ ok: true, mode: body.mode })
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (e) {
    console.error('[stock-price-drop]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Stock price drop request failed' }, { status: 500 })
  }
}
