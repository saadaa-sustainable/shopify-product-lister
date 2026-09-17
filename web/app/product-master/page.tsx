import { TriangleAlert } from 'lucide-react'
import { getSessionUser } from '@/lib/auth'
import { listTaxonomy } from '@/lib/product-taxonomy'
import { fetchProductMasterFamilies, fetchProductTaxonomyCounts } from '@/lib/product-master-data'
import { MasterHubTabs } from '@/components/product-master/MasterHubTabs'

export const dynamic = 'force-dynamic'

/**
 * Master Hub — the DAM's Master Hub, rendered here against the same tables.
 * Data is read on the server so the boards open populated; writes go through
 * /api/taxonomy and refresh the route.
 */
export default async function ProductMasterPage() {
  const user = await getSessionUser()
  // The API enforces this too; the flag only hides controls the server would reject.
  const canManageTaxonomy = user?.role === 'admin'

  try {
    const [families, taxonomyCounts, taxonomy] = await Promise.all([
      fetchProductMasterFamilies(),
      fetchProductTaxonomyCounts(),
      listTaxonomy(),
    ])
    return (
      <MasterHubTabs
        families={families}
        taxonomyCounts={taxonomyCounts}
        taxonomy={taxonomy}
        canManageTaxonomy={canManageTaxonomy}
      />
    )
  } catch (e) {
    return (
      <div role="alert" className="flex items-start gap-2.5 rounded-[12px] border border-[var(--error-mid)]/40 bg-[var(--error-bg)] px-4 py-3.5 text-[13px] text-[var(--error-text)]">
        <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
        <span>{e instanceof Error ? e.message : String(e)}</span>
      </div>
    )
  }
}
