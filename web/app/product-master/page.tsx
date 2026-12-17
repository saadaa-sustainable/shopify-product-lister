import { TriangleAlert } from 'lucide-react'
import { getSessionUser } from '@/lib/auth'
import { HistoryButton } from '@/components/history/HistoryButton'
import { KnowMoreButton } from '@/components/product-master/KnowMore'
import { MasterHubTabs } from '@/components/product-master/MasterHubTabs'
import { MASTER_HUB_HERO } from '@/components/product-master/hero'
import { PageHero } from '@/components/kit'
import { fetchFamilyImages } from '@/lib/product-master-data'
import { loadDiscontinueState } from '@/lib/discontinue-data'
import { canDiscontinue } from '@/lib/discontinue'
import { loadMasterHub } from './data'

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
  const tools = <><HistoryButton area="product_master" title="Master Hub history" /><KnowMoreButton /></>

  try {
    // Photos are decoration: a failed read shows placeholders, never an error page.
    // Discontinued state is read live from Shopify; if that fails the board still opens (badges off, a line says so).
    const [{ families, taxonomyCounts, taxonomy }, images, discontinued] = await Promise.all([
      loadMasterHub(),
      fetchFamilyImages().catch(() => ({} as Record<string, string[]>)),
      loadDiscontinueState().catch(() => null),
    ])
    return (
      <MasterHubTabs
        families={families}
        taxonomyCounts={taxonomyCounts}
        taxonomy={taxonomy}
        images={images}
        discontinued={discontinued}
        canDiscontinue={canDiscontinue(user)}
        canManageTaxonomy={canManageTaxonomy}
        tools={tools}
      />
    )
  } catch (e) {
    return (
      <div className="flex flex-col gap-6">
        <PageHero {...MASTER_HUB_HERO} actions={tools} />
        <div role="alert" className="flex items-start gap-2.5 rounded-[14px] border border-[var(--error-mid)]/40 bg-[var(--error-bg)] px-4 py-3.5 text-[13px] text-[var(--error-text)]">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
          <span>{e instanceof Error ? e.message : String(e)}</span>
        </div>
      </div>
    )
  }
}
