import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { listTaxonomy, TaxonomyConfigError } from '@/lib/product-taxonomy'
import { isMasterTab, rowsToCsv } from '@/lib/master-hub'
import {
  fetchProductMasterFamilies,
  fetchProductMasterRows,
  fetchProductTaxonomyCounts,
} from '@/lib/product-master-data'

export const runtime = 'nodejs'

/** "Export all CSV" — the current tab's rows, same shape the DAM exports. */
export async function GET(req: NextRequest) {
  if (!await getSessionUser()) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const tab = req.nextUrl.searchParams.get('tab')
  if (!isMasterTab(tab)) return NextResponse.json({ error: 'invalid master tab' }, { status: 400 })

  try {
    let rows: Record<string, unknown>[]
    if (tab === 'products') {
      rows = await fetchProductMasterRows() as unknown as Record<string, unknown>[]
    } else if (tab === 'errors') {
      const [families, taxonomy, counts] = await Promise.all([
        fetchProductMasterFamilies(), listTaxonomy(), fetchProductTaxonomyCounts(),
      ])
      const count = new Map(counts.map(row => [`${row.kind}:${row.label}`, row.product_count]))
      rows = [
        ...taxonomy
          .filter(row => ['sub_category', 'fabric', 'fit'].includes(row.kind) && row.is_active && !count.get(`${row.kind}:${row.label}`))
          .map(row => ({ problem_type: 'Unmapped taxonomy value', dimension: row.kind, label: row.label, code: row.code, product_count: 0 })),
        ...families
          .filter(family => family.is_working && (!family.has_sub_category || !family.has_fabric || !family.has_fit))
          .map(family => ({
            problem_type: 'Product mapping missing', base_sku: family.base_sku,
            title: family.product_type || family.title, category: family.category,
            missing_dimensions: [!family.has_sub_category && 'Sub Category', !family.has_fabric && 'Fabric', !family.has_fit && 'Fit'].filter(Boolean).join(', '),
            working_variants: family.working_variants,
          })),
      ]
    } else {
      rows = (await listTaxonomy()).filter(row => row.kind === tab) as unknown as Record<string, unknown>[]
    }

    return new Response(rowsToCsv(rows), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="master-hub-${tab}-${new Date().toISOString().slice(0, 10)}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (e) {
    const status = e instanceof TaxonomyConfigError ? 503 : 400
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status })
  }
}
