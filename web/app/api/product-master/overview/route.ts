import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { TaxonomyConfigError } from '@/lib/product-taxonomy'
import { COUNT_KINDS, overviewItems, taxonomyOverviewGroups, type CountKind } from '@/lib/master-hub'
import { fetchProductFamilyRows, fetchProductRowsForTaxonomy } from '@/lib/product-master-data'

export const runtime = 'nodejs'

/**
 * Overview overlays of the Master Hub.
 *  ?code=SDCP[&archived=1]      → every colour product in that family
 *  ?field=fabric&label=Cotton   → every product code carrying that value
 */
export async function GET(req: NextRequest) {
  if (!await getSessionUser()) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  try {
    const code = (sp.get('code') ?? '').trim()
    if (code) {
      if (code.length > 120) return NextResponse.json({ error: 'Invalid product code' }, { status: 400 })
      const rows = await fetchProductFamilyRows(code, sp.get('archived') === '1')
      return NextResponse.json({ items: overviewItems(rows) })
    }

    const field = sp.get('field') ?? ''
    const label = (sp.get('label') ?? '').trim()
    if (!COUNT_KINDS.includes(field as CountKind)) return NextResponse.json({ error: 'Invalid taxonomy field' }, { status: 400 })
    if (!label || label.length > 120) return NextResponse.json({ error: 'Invalid taxonomy value' }, { status: 400 })
    const rows = await fetchProductRowsForTaxonomy(field as CountKind, label)
    return NextResponse.json({ groups: taxonomyOverviewGroups(rows) })
  } catch (e) {
    const status = e instanceof TaxonomyConfigError ? 503 : 400
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status })
  }
}
