import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser, requireUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { listAbCopies, lookupAbProducts, syncAbStock } from '@/lib/ab-copy'

export const runtime = 'nodejs'
export const maxDuration = 300

/** A/B test copies (products tagged ab-hide) and the originals they copy. */
export async function GET() {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    return NextResponse.json({ copies: await listAbCopies(clientFromEnv()) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

/** POST { action: 'lookup', field: 'sku' | 'title', values } → products for the A/B page (read-only).
 *  POST { action: 'sync' } → copies each original's per-SKU available stock to its -2 copy (writes;
 *  also run by the nightly with x-cron-key). */
export async function POST(req: Request) {
  const isCron = !!process.env.CRON_SECRET && req.headers.get('x-cron-key') === process.env.CRON_SECRET
  const sessionUser = await getSessionUser()
  if (!sessionUser && !isCron) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = (await req.json().catch(() => ({}))) as { action?: unknown; field?: unknown; values?: unknown }
  try {
    const client = clientFromEnv()
    if (body.action === 'lookup') {
      const values = Array.isArray(body.values) ? body.values.filter((v): v is string => typeof v === 'string' && v.length <= 100) : []
      if (!values.length) return NextResponse.json({ error: 'Add at least one code' }, { status: 400 })
      return NextResponse.json({ products: await lookupAbProducts(client, body.field === 'title' ? 'title' : 'sku', values) })
    }
    if (body.action === 'sync') {
      const r = await syncAbStock(client)
      // the nightly run is recorded in job_runs; a change-log row each night would only be noise
      if (r.updated && sessionUser) logChange(sessionUser.name, sessionUser.role, 'A/B copies stock synced', `${r.updated} variant(s) updated across ${r.copies} A/B copies`)
      return NextResponse.json({ ...r, ...(r.ok ? {} : { error: r.errors.join('; ') }) }, { status: r.ok ? 200 : 500 })
    }
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
