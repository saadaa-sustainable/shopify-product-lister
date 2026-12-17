import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { TaxonomyConfigError } from '@/lib/product-taxonomy'
import { COUNT_KINDS, overviewItems, taxonomyOverviewGroups, type CountKind } from '@/lib/master-hub'
import { fetchProductFamilyRows, fetchProductRowsForTaxonomy } from '@/lib/product-master-data'
import { clientFromEnv } from '@/lib/shopify-client'
import { fetchDiscontinuedIds, taggedAmong } from '@/lib/discontinue'
import type { OverviewItem } from '@/lib/master-hub'

export const runtime = 'nodejs'

/**
 * Overview overlays of the Master Hub.
 *  ?code=SDCP[&archived=1]      → every colour product in that family
 *  ?field=fabric&label=Cotton   → every product code carrying that value
 */
/** Marks each colour discontinued or not; a failed Shopify read leaves the flag off (shown as unknown, never as "not discontinued"). */
async function withDiscontinued<T>(items: OverviewItem[], read: (ids: string[]) => Promise<Set<string>>, apply: (mark: (it: OverviewItem) => OverviewItem) => T): Promise<T> {
  try {
    const tagged = await read(items.flatMap(it => (it.productId ? [it.productId] : [])))
    return apply(it => ({ ...it, discontinued: it.productId ? tagged.has(it.productId) : false }))
  } catch {
    return apply(it => it)
  }
}

export async function GET(req: NextRequest) {
  if (!await getSessionUser()) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  try {
    const code = (sp.get('code') ?? '').trim()
    if (code) {
      if (code.length > 120) return NextResponse.json({ error: 'Invalid product code' }, { status: 400 })
      const rows = await fetchProductFamilyRows(code, sp.get('archived') === '1')
      const items = overviewItems(rows)
      // Read by id, so a colour discontinued a second ago already shows it.
      return NextResponse.json({ items: await withDiscontinued(items, ids => taggedAmong(clientFromEnv(), ids), mark => items.map(mark)) })
    }

    const field = sp.get('field') ?? ''
    const label = (sp.get('label') ?? '').trim()
    if (!COUNT_KINDS.includes(field as CountKind)) return NextResponse.json({ error: 'Invalid taxonomy field' }, { status: 400 })
    if (!label || label.length > 120) return NextResponse.json({ error: 'Invalid taxonomy value' }, { status: 400 })
    const rows = await fetchProductRowsForTaxonomy(field as CountKind, label)
    const groups = taxonomyOverviewGroups(rows)
    return NextResponse.json({
      groups: await withDiscontinued(groups.flatMap(g => g.items), () => fetchDiscontinuedIds(clientFromEnv()), mark => groups.map(g => ({ ...g, items: g.items.map(mark) }))),
    })
  } catch (e) {
    const status = e instanceof TaxonomyConfigError ? 503 : 400
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status })
  }
}
