'use client'

import { AlertTriangle, ImageOff, Package } from 'lucide-react'
import { CARD, CHIP, TONE } from '@/lib/ui-chrome'
import { bundleReadiness, hasValidLegacySlots, type Bundle } from '@/lib/bundles'

/** The two states that stop a bundle from selling, said plainly. */
export function bundleIssues(bundle: Bundle): { label: string; tone: 'warning' | 'error' }[] {
  const issues: { label: string; tone: 'warning' | 'error' }[] = []
  const readiness = bundleReadiness(bundle)
  if (readiness === 'unknown') issues.push({ label: bundle.parentLinksComplete === false ? 'Linked products incomplete' : 'Offer status unavailable', tone: 'warning' })
  else if (bundle.parents.length === 0) issues.push({ label: 'No bundle product', tone: 'error' })
  else if (readiness === 'needs-attention') issues.push({
    label: bundle.slotCount < 2 || bundle.slotCount > 6 || (bundle.source === 'combo_family' && !bundle.styleCode) || (bundle.source === 'combo_config' && (!hasValidLegacySlots(bundle) || bundle.parents.some(p => p.status === 'ACTIVE' && Number(p.title.match(/Pick Any\s+([2-6])\b/i)?.[1] ?? bundle.slotCount) !== bundle.slotCount)))
      ? 'Incomplete bundle config'
      : !bundle.parents.some(p => p.status === 'ACTIVE') ? 'No active bundle product' : 'Needs offer ID',
    tone: 'warning',
  })
  return issues
}

/**
 * Card view. Leads with the bundle product's own image — what the shopper sees on
 * the PDP — because that is how merchandising recognises a bundle. A combo with no
 * product has no image by definition, so it falls back to a plain marker rather
 * than borrowing a member's photo and implying a product that does not exist.
 */
export function BundleCard({ bundle, onOpen }: { bundle: Bundle; onOpen: () => void }) {
  const parent = bundle.parents[0]
  const issues = bundleIssues(bundle)
  const draft = parent?.status === 'DRAFT'

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`${CARD} group flex w-full flex-col overflow-hidden text-left transition-shadow hover:shadow-[var(--shadow-sm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]`}
    >
      <span className="relative block aspect-[4/5] w-full overflow-hidden bg-[var(--bg-page-alt)]">
        {parent?.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={parent.image}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-[var(--dur-slow)] group-hover:scale-[1.02]"
          />
        ) : (
          <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[var(--text-tertiary)]">
            {bundle.parents.length === 0 ? <Package className="h-6 w-6" /> : <ImageOff className="h-6 w-6" />}
            <span className="text-[11px]">{bundle.parentLinksComplete === false ? 'Product links incomplete' : bundle.parents.length === 0 ? 'No bundle product' : 'No image'}</span>
          </span>
        )}

        {/* Slot count reads as the product's defining number, so it leads. */}
        <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[var(--text-primary)] px-2.5 py-1 text-[11.5px] font-bold text-[var(--bg-white)]">
          Pick Any {bundle.slotCount}
        </span>

        {draft && (
          <span className={`${CHIP} absolute right-2.5 top-2.5 ${TONE.neutral} bg-[var(--bg-white)]`}>Draft</span>
        )}
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-1.5 px-3.5 py-3">
        <span className="truncate text-[13.5px] font-semibold leading-tight text-[var(--text-primary)]">
          {parent?.title ?? bundle.displayName}
        </span>
        <span className="truncate text-[11.5px] text-[var(--text-tertiary)]">
          {bundle.source === 'combo_family' ? `Colours follow ${bundle.styleCode || 'style code'}` : `${bundle.handles.length} colours to choose from`}
        </span>
        {issues.length > 0 && (
          <span className="mt-0.5 flex flex-wrap gap-1.5">
            {issues.map(i => (
              <span key={i.label} className={`${CHIP} ${TONE[i.tone]}`}>
                <AlertTriangle className="h-3 w-3" />
                {i.label}
              </span>
            ))}
          </span>
        )}
      </span>
    </button>
  )
}
