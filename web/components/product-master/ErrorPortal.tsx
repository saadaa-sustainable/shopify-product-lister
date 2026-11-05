'use client'

import { useState } from 'react'
import { TriangleAlert, CheckCircle2 } from 'lucide-react'
import type { TaxonomyError, UnmappedFamily } from '@/lib/master-hub'
import { Drilldown, type DrillSpec } from './Drilldown'

interface ErrorPortalProps {
  errors: TaxonomyError[]
  unmapped: UnmappedFamily[]
}

/**
 * Error Portal — both directions of a broken taxonomy link:
 *  1. Master values that map to ZERO products (nothing tagged with them yet).
 *  2. PRODUCTS whose Shopify tags miss one or more dimensions (fresh syncs) —
 *     per product code, naming exactly which tags to add.
 */
export function ErrorPortal({ errors, unmapped }: ErrorPortalProps) {
  const [drill, setDrill] = useState<DrillSpec | null>(null)
  const openUnmapped = () => setDrill({
    title: 'Products Missing Taxonomy Tags',
    columns: [
      { key: 'product_code', label: 'Product Code', width: 150 },
      { key: 'product', label: 'Product', width: 260 },
      { key: 'master_category', label: 'Master Category', width: 170, filterable: true },
      { key: 'skus', label: 'SKUs', width: 90, align: 'right' },
      { key: 'missing', label: 'Missing Tags', width: 220, filterable: true },
    ],
    rows: unmapped.map(family => ({
      product_code: family.base_sku,
      product: family.title,
      master_category: family.category ?? '—',
      skus: family.variants,
      missing: family.missing.join(' + '),
    })),
  })
  const openUnused = () => setDrill({
    title: 'Master Values Not Used in Shopify',
    columns: [
      { key: 'dimension', label: 'Dimension', width: 150, filterable: true },
      { key: 'value', label: 'Value', width: 220 },
      { key: 'code', label: 'Code', width: 120 },
      { key: 'products', label: 'Products in DAM', width: 150, align: 'right' },
    ],
    rows: errors.map(({ kindTitle, value }) => ({
      dimension: kindTitle,
      value: value.label,
      code: value.code,
      products: 0,
    })),
  })

  return (
    <div className="flex flex-col gap-3">
      {errors.length === 0 && unmapped.length === 0 ? (
        <div className="flex items-center gap-2.5 rounded-[12px] border border-[#4CAF7D]/30 bg-[#4CAF7D]/8 px-4 py-3.5">
          <CheckCircle2 size={16} className="text-[#2E7D52]" aria-hidden />
          <p className="text-[13px] text-[#1E6B42] font-semibold">No errors — every Master value maps to products, and every product is fully tagged.</p>
        </div>
      ) : (
        <>
          {/* ── Direction 2: products missing taxonomy tags ── */}
          {unmapped.length > 0 && (
            <>
              <button type="button" onClick={openUnmapped} className="w-full rounded-[12px] border border-[#F0A732]/45 bg-[#F0A732]/8 px-4 py-3 text-left transition hover:border-[#F0A732] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C61E]">
                <p className="flex items-center gap-2 text-[13px] font-semibold text-[#B26B38]">
                  <TriangleAlert size={14} aria-hidden /> Products missing taxonomy tags — {unmapped.length} product code{unmapped.length === 1 ? '' : 's'}
                </p>
                <p className="mt-0.5 text-[11.5px] text-[#8A6A38] leading-snug">
                  These products are in the DAM but their Shopify tags don&apos;t carry every dimension yet, so
                  they show <strong>unmapped</strong> chips on the Product Master board. Add the missing tags in Shopify
                  (e.g. <code className="rounded bg-white/60 px-1">Fabric - &lt;name&gt;</code>, <code className="rounded bg-white/60 px-1">Fit - &lt;name&gt;</code>,
                  a sub-category tag) — the next sync fills them in.
                </p>
              </button>

              <div className="rounded-[18px] border border-[var(--k-line)] bg-[var(--k-paper)] shadow-[var(--k-shadow)] overflow-x-auto">
                <table className="w-full min-w-[640px] text-left">
                  <thead>
                    <tr className="border-b border-[#F1ECDE] bg-[#FBFAF6]">
                      {['Product Code', 'Product', 'Master Category', 'SKUs', 'Missing tags', 'What to do'].map(h => (
                        <th key={h} className="px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#9A9384] whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F5F1E6]">
                    {unmapped.map(f => (
                      <tr key={f.base_sku} className="hover:bg-[#FDFBF7]">
                        <td className="px-3 py-2"><span className="rounded-md bg-[#F0EAD6] px-1.5 py-0.5 text-[11px] font-semibold text-[#8C5A2B]">{f.base_sku}</span></td>
                        <td className="px-3 py-2 text-[12.5px] font-semibold text-[#161513]">{f.title}</td>
                        <td className="px-3 py-2 text-[12px] text-[#6B5F58] whitespace-nowrap">{f.category ?? '—'}</td>
                        <td className="px-3 py-2 text-[12px] text-[#6B5F58] tabular-nums">{f.variants}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex flex-wrap gap-1">
                            {f.missing.map(m => (
                              <span key={m} className="inline-flex items-center gap-1 rounded-full bg-[#F0A732]/12 px-2 py-0.5 text-[10.5px] font-semibold text-[#B26B38]">
                                <TriangleAlert size={10} aria-hidden /> {m}
                              </span>
                            ))}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[11.5px] text-[#9A9384]">Tag {f.base_sku} in Shopify with {f.missing.join(' + ')}, then sync.</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {/* ── Direction 1: master values with zero products ── */}
          {errors.length > 0 && (
          <>
          <button type="button" onClick={openUnused} className="w-full rounded-[12px] border border-[#E05252]/35 bg-[#E05252]/6 px-4 py-3 text-left transition hover:border-[#E05252] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C61E]">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-[#B23B3B]">
              <TriangleAlert size={14} aria-hidden /> In Master but not in Shopify — {errors.length} value{errors.length === 1 ? '' : 's'}
            </p>
            <p className="mt-0.5 text-[11.5px] text-[#8A5050] leading-snug">
              These taxonomy values have <strong>zero products mapped</strong>. Tag the products in Shopify
              (e.g. <code className="rounded bg-white/60 px-1">Fabric - &lt;name&gt;</code>, <code className="rounded bg-white/60 px-1">Fit - &lt;name&gt;</code>,
              a sub-category tag, or the bare code) — the DAM&apos;s sync picks them up and they arrive here automatically.
            </p>
          </button>

            <div className="rounded-[18px] border border-[var(--k-line)] bg-[var(--k-paper)] shadow-[var(--k-shadow)] overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead>
                  <tr className="border-b border-[#F1ECDE] bg-[#FBFAF6]">
                    {['Dimension', 'Value', 'Code', 'Products in DAM', 'What to do'].map(h => (
                      <th key={h} className="px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#9A9384] whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5F1E6]">
                  {errors.map(({ kind, kindTitle, value }) => (
                    <tr key={`${kind}-${value.row_id}`} className="hover:bg-[#FDFBF7]">
                      <td className="px-3 py-2 text-[12px] text-[#6B5F58] whitespace-nowrap">{kindTitle}</td>
                      <td className="px-3 py-2 text-[12.5px] font-semibold text-[#161513]">{value.label}</td>
                      <td className="px-3 py-2"><span className="rounded-md bg-[#F0EAD6] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#8C5A2B]">{value.code}</span></td>
                      <td className="px-3 py-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#E05252]/15 px-2 py-0.5 text-[10.5px] font-semibold text-[#B23B3B]">
                          <TriangleAlert size={10} aria-hidden /> 0
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[11.5px] text-[#9A9384]">Tag products in Shopify with &ldquo;{value.label}&rdquo; (or code {value.code}), then sync.</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
          )}
        </>
      )}
      {drill && <Drilldown spec={drill} onClose={() => setDrill(null)} />}
    </div>
  )
}
