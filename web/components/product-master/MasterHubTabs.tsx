'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { Download } from 'lucide-react'
import type { TaxonomyRow } from '@/lib/product-taxonomy'
import {
  DIMENSION_TABS, countsByField, taxonomyErrors, unmappedFamilies,
  type MasterTab, type ProductMasterFamilyRow, type ProductTaxonomyCountRow,
} from '@/lib/master-hub'
import { CoverRing, PageHero } from '@/components/kit'
import { Drilldown, type DrillSpec } from './Drilldown'
import { ErrorPortal } from './ErrorPortal'
import { ProductMasterDashboard } from './ProductMasterDashboard'
import { TaxonomyBoard } from './TaxonomyBoard'
import { MASTER_HUB_HERO } from './hero'
import type { CodeState } from '@/lib/discontinue'

interface MasterHubTabsProps {
  families: ProductMasterFamilyRow[]
  taxonomyCounts: ProductTaxonomyCountRow[]
  taxonomy: TaxonomyRow[]
  /** Product code → colour photos for the product board. */
  images?: Record<string, string[]>
  /** Product code → discontinued colours; null when Shopify could not be read. */
  discontinued?: Record<string, CodeState> | null
  /** Sohan, Devesh and the founders only (lib/discontinue canDiscontinue). */
  canDiscontinue?: boolean
  canManageTaxonomy: boolean
  /** History + Know more, rendered by the server page into the hero actions. */
  tools?: ReactNode
}

type MappedKey = 'working_sub_mapped' | 'working_fabric_mapped' | 'working_fit_mapped'

/** Master Hub: hero + coverage strip, then the product board, one master per dimension, Error Portal. */
export function MasterHubTabs({ families, taxonomyCounts, taxonomy, images = {}, discontinued = null, canDiscontinue = false, canManageTaxonomy, tools }: MasterHubTabsProps) {
  const [tab, setTab] = useState<MasterTab>('products')
  const [drill, setDrill] = useState<DrillSpec | null>(null)

  // Mapped-product counts per taxonomy label — same working set as the product
  // board, so the "N products mapped" numbers agree with what the board shows.
  const counts = useMemo(() => countsByField(taxonomyCounts), [taxonomyCounts])
  const errors = useMemo(() => taxonomyErrors(taxonomy, counts), [taxonomy, counts])
  const unmapped = useMemo(() => unmappedFamilies(families), [families])
  const errorCount = errors.length + unmapped.length

  // Coverage over the working set (Active + Draft, is_active) — archived and
  // plus-size-split noise excluded.
  const workingRows = useMemo(() => families.filter(row => row.is_working), [families])
  const stats = useMemo(() => ({
    families: workingRows.length,
    variants: families.reduce((sum, row) => sum + row.working_variants, 0),
    sub: families.reduce((sum, row) => sum + row.working_sub_mapped, 0),
    fabric: families.reduce((sum, row) => sum + row.working_fabric_mapped, 0),
    fit: families.reduce((sum, row) => sum + row.working_fit_mapped, 0),
  }), [families, workingRows])
  const pct = (n: number) => (stats.variants ? Math.round((n / stats.variants) * 100) : 0)

  const openCoverage = (title: string, mappedKey?: MappedKey) => setDrill({
    title,
    note: mappedKey
      ? 'Family-level contributors. Card percentage uses mapped variants divided by working variants.'
      : 'Active and draft product families contributing to this KPI.',
    columns: [
      { key: 'product_code', label: 'Product Code', width: 140 },
      { key: 'product', label: 'Product', width: 260 },
      { key: 'status', label: 'Status', width: 110, filterable: true },
      { key: 'variants', label: 'Working Variants', width: 150, align: 'right' },
      ...(mappedKey ? [
        { key: 'mapped', label: 'Mapped Variants', width: 145, align: 'right' as const },
        { key: 'coverage', label: 'Coverage', width: 110, align: 'right' as const },
      ] : []),
    ],
    rows: workingRows.map(row => ({
      product_code: row.base_sku,
      product: row.title ?? row.product_type ?? '—',
      status: row.status ?? '—',
      variants: row.working_variants,
      ...(mappedKey ? {
        mapped: row[mappedKey],
        coverage: row.working_variants ? `${Math.round((row[mappedKey] / row.working_variants) * 100)}%` : '—',
      } : {}),
    })),
  })

  const fmt = (n: number) => n.toLocaleString('en-IN')
  const rings = [
    { label: 'Sub category', n: stats.sub, color: '#A16207' },
    { label: 'Fabric', n: stats.fabric, color: 'var(--k-rust)' },
    { label: 'Fit', n: stats.fit, color: 'var(--k-green)' },
  ]
  const strip: { value: string; label: string; open: () => void; bad?: boolean }[] = [
    { value: fmt(stats.families), label: 'product codes', open: () => openCoverage('Product Codes') },
    { value: fmt(stats.variants), label: 'variants', open: () => openCoverage('Variants') },
    { value: `${pct(stats.sub)}%`, label: 'sub category', open: () => openCoverage('Sub-category Coverage', 'working_sub_mapped') },
    { value: `${pct(stats.fabric)}%`, label: 'fabric', open: () => openCoverage('Fabric Coverage', 'working_fabric_mapped') },
    { value: `${pct(stats.fit)}%`, label: 'fit', open: () => openCoverage('Fit Coverage', 'working_fit_mapped') },
    { value: fmt(errorCount), label: 'errors to fix', open: () => setTab('errors'), bad: errorCount > 0 },
  ]

  const tabs: { key: MasterTab; label: string }[] = [
    { key: 'products', label: 'Product Master' },
    ...DIMENSION_TABS.map(d => ({ key: d.kind as MasterTab, label: d.tab })),
    { key: 'errors', label: 'Error Portal' },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHero
        {...MASTER_HUB_HERO}
        actions={<>
          <button type="button" className="k-btn k-btn--y" onClick={() => setTab('errors')}>Open Error Portal · {fmt(errorCount)}</button>
          <a href={`/api/product-master/export.csv?tab=${encodeURIComponent(tab)}`} download className="k-btn">
            <Download className="h-4 w-4" aria-hidden /> Export all CSV
          </a>
          {tools}
        </>}
        art={
          <div className="grid grid-cols-3 gap-3 rounded-[18px] border border-dashed border-[var(--k-hero-line)] bg-[var(--k-cream-4)] p-[18px] max-[420px]:gap-1.5 max-[420px]:p-3">
            {rings.map((r, i) => (
              <CoverRing key={r.label} value={pct(r.n)} label={r.label} sub={`${fmt(r.n)} mapped`} color={r.color} delayMs={i * 140} size={92} />
            ))}
          </div>
        }
      />

      {/* Coverage strip — each number opens the families behind it. */}
      <div className="k-stat-c">
        <section className="k-stat" aria-label="Warehouse" style={{ '--n': strip.length } as React.CSSProperties}>
          {strip.map(s => (
            <div key={s.label} className="!p-0">
              <button type="button" onClick={s.open} className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-[inherit] px-2.5 py-3.5 text-center transition-colors hover:bg-[var(--k-hover)] focus-visible:bg-[var(--k-hover)] focus-visible:outline-none">
                <span className="k-sv" style={s.bad ? { color: 'var(--k-rust)' } : undefined}>{s.value}</span>
                <span className="k-sl">{s.label}</span>
              </button>
            </div>
          ))}
        </section>
      </div>

      <nav className="k-tabs" aria-label="Masters">
        {tabs.map(t => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={tab === t.key} className={tab === t.key ? 'k-tab on' : 'k-tab'}>
            {t.label}
            {t.key === 'errors' && errorCount > 0 && (
              <span className="rounded-full bg-[var(--k-rust)] px-[8px] py-px text-[11px] font-semibold text-[#FFFDF9]">{errorCount}</span>
            )}
          </button>
        ))}
      </nav>

      <div>
        {tab === 'products' && <ProductMasterDashboard families={families} taxonomy={taxonomy} images={images} discontinued={discontinued} canDiscontinue={canDiscontinue} />}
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

      {drill && <Drilldown spec={drill} onClose={() => setDrill(null)} />}
    </div>
  )
}
