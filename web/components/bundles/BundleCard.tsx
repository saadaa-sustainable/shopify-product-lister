'use client'

import { ImageOff, Package } from 'lucide-react'
import { KCard } from '@/components/kit'
import { cdnImg } from '@/lib/cdn'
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

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
/** "3299.00" → "3,299"; empty when Shopify gave no price. */
export function rupees(v: string | null | undefined): string {
  const n = Number(v)
  return v && Number.isFinite(n) && n > 0 ? inr.format(n) : ''
}

const STATUS_TONE: Record<string, string> = { ACTIVE: 'var(--k-green)', DRAFT: 'var(--k-tone-amber)', UNLISTED: 'var(--k-tone-blue)', ARCHIVED: 'var(--k-mute)' }
const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase()

/**
 * Photo grid: one real member product per slot, laid out so the count reads at a glance.
 * Fixed 4:3 frame so every card in a row is the same height; photos are contained, never
 * cropped, so a whole garment is always visible.
 */
export function BundleMedia({ photos, alt, empty }: { photos: string[]; alt: string; empty: React.ReactNode }) {
  const n = photos.length
  const cols = n <= 3 ? n : n === 4 ? 2 : 3
  const rows = Math.ceil(n / cols)
  if (!n) return <span className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1.5 rounded-[14px] bg-[var(--k-cream-3)] text-[var(--k-mute)]">{empty}</span>
  return (
    <span className="grid aspect-[4/3] w-full gap-[4px] overflow-hidden rounded-[14px] bg-[var(--k-line-2)]"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
      {photos.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={cdnImg(src, 160)} alt={`${alt} — choice ${i + 1}`} loading="lazy" decoding="async"
          className="block h-full min-h-0 w-full bg-[var(--k-paper)] object-contain" />
      ))}
    </span>
  )
}

/**
 * Card view. Leads with the bundle's real member products — a Pick Any 2 shows two
 * products of the same family — because that is what the shopper is choosing between.
 * Falls back to the bundle product's own image, then to a plain marker when there is
 * no product at all, rather than implying a product that does not exist.
 */
export function BundleCard({ bundle, photos, onOpen }: { bundle: Bundle; photos: string[]; onOpen: () => void }) {
  const parent = bundle.parents[0]
  const issues = bundleIssues(bundle)
  const price = rupees(parent?.price)
  const compare = rupees(parent?.compareAtPrice)
  const title = parent?.title ?? bundle.displayName

  return (
    <KCard onClick={onOpen} className="flex h-full flex-col p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--k-y-line)]">
      <BundleMedia photos={photos} alt={title} empty={<>
        {bundle.parents.length === 0 ? <Package className="h-6 w-6" /> : <ImageOff className="h-6 w-6" />}
        <span className="text-[11px]">{bundle.parentLinksComplete === false ? 'Product links incomplete' : bundle.parents.length === 0 ? 'No bundle product' : 'No image'}</span>
      </>} />
      <span className="flex min-w-0 flex-1 flex-col gap-[4px] px-1 pb-0.5 pt-2.5">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-[var(--k-ink-fixed,#161513)] px-2 py-0.5 text-[11px] font-semibold text-[#F5CE3E]">Pick Any {bundle.slotCount}</span>
          {parent && <span className="k-st" style={{ color: STATUS_TONE[parent.status] ?? 'var(--k-mute)' }}>{titleCase(parent.status)}</span>}
        </span>
        <span className="text-[14px] font-semibold leading-[1.3]">{title}</span>
        <span className="text-[13px] text-[var(--k-ink-3)]">
          {price && <><b>₹{price}</b>{compare && compare !== price && <> <s className="text-[var(--k-mute-2)]">₹{compare}</s></>} · </>}
          {bundle.source === 'combo_family' ? `Colours follow ${bundle.styleCode || 'style code'}` : `${bundle.handles.length} colours to choose from`}
        </span>
        {issues.map(i => (
          <span key={i.label} className="k-st" style={{ color: i.tone === 'error' ? 'var(--k-rust)' : 'var(--k-brown)' }}>{i.label}</span>
        ))}
      </span>
    </KCard>
  )
}
