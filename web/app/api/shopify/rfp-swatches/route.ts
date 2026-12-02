import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { loadCredentials, logChange } from '@/lib/change-log'
import { runIdFrom } from '@/lib/nightly-tasks'
import { syncRfpSwatches } from '@/lib/rfp-swatches'

export const runtime = 'nodejs'
export const maxDuration = 120

/** Shopify colour swatches → RFP sheet tab "SHOPIFY SWATCHES" (read by the sheet's Gemini Product Specification
 *  Dashboard). POST { action: 'preview' } counts only; POST { action: 'publish' } rewrites the tab (nightly). */
export async function POST(req: Request) {
  const cronKey = req.headers.get('x-cron-key')
  const isCron = !!process.env.CRON_SECRET && cronKey === process.env.CRON_SECRET
  const sessionUser = await getSessionUser()
  if (!sessionUser && !isCron) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const user = sessionUser ?? { name: 'Nightly job', role: 'system' }
  const body = (await req.json().catch(() => ({}))) as { action?: unknown }
  const dry = body.action === 'preview'
  try {
    const creds = await loadCredentials()
    if (!creds) throw new Error('Google service account is not configured')
    const r = await syncRfpSwatches(clientFromEnv(), creds, { dry })
    if (r.written) await logChange(user.name, user.role, 'RFP sheet swatches updated', `SHOPIFY SWATCHES tab: ${r.rows} colours across ${r.styles} styles (was ${r.before})`, { runId: runIdFrom(req) })
    return NextResponse.json({ ok: !r.stopped, action: dry ? 'preview' : 'publish', ...r }, { status: r.stopped ? 500 : 200 })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const hint = /permission|403/i.test(msg) ? ' — share the RFP sheet with the Lister service account as Editor' : ''
    return NextResponse.json({ ok: false, error: msg + hint }, { status: 500 })
  }
}
