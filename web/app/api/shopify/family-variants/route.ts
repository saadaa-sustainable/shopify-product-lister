import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { clientFromEnv } from '@/lib/shopify-client'
import { FAMILY_TAG_RE, syncFamilyVariants } from '@/lib/family-variants'
import { ensureFamilyView } from '@/lib/family-views'

export const runtime = 'nodejs'

/**
 * Colour-family sync. Called once per family by the Upload step after a batch
 * (with `includeIds` = the products it just created, in sheet order — Shopify's
 * tag search lags creation by a while, so ids are passed explicitly), and by
 * the Master Hub's "Sync colour list" action for existing families.
 * Writes `custom.product_variants` on every live product carrying the code.
 */
export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (user.role !== 'admin' && user.role !== 'uploader') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json().catch(() => ({}))
  const code = String(body.code ?? '').trim().toUpperCase()
  if (!FAMILY_TAG_RE.test(code)) return NextResponse.json({ error: 'Not a style code (e.g. SDCP)' }, { status: 400 })
  const includeIds = Array.isArray(body.includeIds)
    ? body.includeIds.map(String).filter((s: string) => /^(gid:\/\/shopify\/Product\/)?\d+$/.test(s.trim())).slice(0, 200)
    : []

  try {
    const dryRun = body.dryRun === true
    const client = clientFromEnv()
    const result = await syncFamilyVariants(client, code, { includeIds, dryRun })
    // The Products-page view named after the code — checked on a dry run,
    // created on apply. Its failure is reported, never fatal.
    if (result.members > 0) result.view = await ensureFamilyView(client, code, { dryRun })
    if (dryRun) return NextResponse.json(result)
    void logChange(
      user.name, user.role, 'Colour family synced',
      `${code}: ${result.members} products, ${result.updated} rewritten` +
      (result.view?.created ? ', Products view created' : '') +
      (result.errors.length ? ` — ${result.errors.join('; ')}` : '') +
      (result.view?.error ? ` — view: ${result.view.error}` : ''),
      { history: { area: 'product_master', subject: code } },
    )
    return NextResponse.json(result)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
