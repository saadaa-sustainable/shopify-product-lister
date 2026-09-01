'use client'

import { useMemo, useState } from 'react'
import { Download, TriangleAlert } from 'lucide-react'
import type { TaxonomyRow } from '@/lib/product-taxonomy'
import {
  DIMENSION_TABS, countsByField, taxonomyErrors, unmappedFamilies,
  type MasterTab, type ProductMasterFamilyRow, type ProductTaxonomyCountRow,
} from '@/lib/master-hub'
import { ErrorPortal } from './ErrorPortal'
import { ProductMasterDashboard } from './ProductMasterDashboard'
import { TaxonomyBoard } from './TaxonomyBoard'

interface MasterHubTabsProps {
  families: ProductMasterFamilyRow[]
  taxonomyCounts: ProductTaxonomyCountRow[]
  taxonomy: TaxonomyRow[]
  canManageTaxonomy: boolean
}

/** Tab shell of the Master Hub: product board, one master per dimension, Error Portal. */
export function MasterHubTabs({ families, taxonomyCounts, taxonomy, canManageTaxonomy }: MasterHubTabsProps) {
  const [tab, setTab] = useState<MasterTab>('products')

  // Mapped-product counts per taxonomy label — same working set as the product
  // board, so the "N products mapped" numbers agree with what the board shows.
  const counts = useMemo(() => countsByField(taxonomyCounts), [taxonomyCounts])
  const errors = useMemo(() => taxonomyErrors(taxonomy, counts), [taxonomy, counts])
  const unmapped = useMemo(() => unmappedFamilies(families), [families])
  const errorCount = errors.length + unmapped.length

  const tabBtn = (key: MasterTab, labelText: string, opts?: { error?: boolean; badge?: number }) => (
    <button
      key={key}
      type="button"
      onClick={() => setTab(key)}
      aria-pressed={tab === key}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-t-[10px] border-x border-t px-3 py-2 text-[12px] font-semibold transition-colors ${
        tab === key
          ? 'border-[#161513] bg-[#161513] text-white'
          : opts?.error
            ? 'border-transparent text-[#B23B3B]/70 hover:text-[#B23B3B]'
            : 'border-transparent text-[#9A9384] hover:text-[#6B5F58]'
      }`}
    >
      {opts?.error && <TriangleAlert size={12} aria-hidden />}
      {labelText}
      {opts?.badge != null && opts.badge > 0 && (
        <span className={`rounded-full px-1.5 py-px text-[9.5px] font-bold text-white ${opts.error ? 'bg-[#E05252]' : 'bg-[#F0A732]'}`}>{opts.badge}</span>
      )}
    </button>
  )

  return (
    <div>
      <div className="flex items-end border-b border-[#E7E2D2] -mb-px">
        <div className="flex min-w-0 flex-1 items-end gap-1 overflow-x-auto">
          {tabBtn('products', 'Product Master')}
          {DIMENSION_TABS.map(d => tabBtn(d.kind, d.tab))}
          {tabBtn('errors', 'Error Portal', { error: true, badge: errorCount })}
        </div>
        <a
          href={`/api/product-master/export.csv?tab=${encodeURIComponent(tab)}`}
          download
          className="mb-1 ml-2 inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-[9px] border border-[#E7E2D2] bg-white px-2.5 text-[11px] font-bold text-[#161513] hover:border-[#F0C61E] hover:bg-[#FFFBEA]"
        >
          <Download size={12} aria-hidden /> Export all CSV
        </a>
      </div>

      <div className="pt-3">
        {tab === 'products' && <ProductMasterDashboard families={families} taxonomy={taxonomy} />}
        {DIMENSION_TABS.map(d =>
          tab === d.kind ? (
            <TaxonomyBoard
              key={d.kind}
              kind={d.kind}
              title={d.title}
              hint={d.hint}
              linked={d.linked}
              overviewField={d.overviewField}
              values={taxonomy.filter(t => t.kind === d.kind)}
              counts={d.overviewField ? counts[d.overviewField] : new Map()}
              canManage={canManageTaxonomy}
            />
          ) : null,
        )}
        {tab === 'errors' && <ErrorPortal errors={errors} unmapped={unmapped} />}
      </div>
    </div>
  )
}
