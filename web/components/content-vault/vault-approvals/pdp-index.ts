import type { SlotFilter, SlotReview, SlotStatus } from './status'

/**
 * Canonical SAADAA Shopify Website PDP 15-slot image indexing & segmentation pattern.
 *
 * Mirrors the exact 1-based Shopify product gallery positions (`#01` → `#15`) used when
 * uploading approved E-Com media to `saadaa-design.myshopify.com` (`lib/content-vault/place.ts`)
 * and `CHANNEL_SLOT_BLUEPRINTS.ecom` in Content Vault.
 *
 * Positions #02 (Model Specs Card) and #15 (GSM & Care Infographic / Flatlay) are pinned
 * merchandising cards kept on Shopify unless an explicit replacement is uploaded.
 */

export type WebsiteMediaSegment =
  | 'full_body'
  | 'model_specs'
  | 'mid_seated'
  | 'candid_motion'
  | 'closeup_detail'
  | 'infographic'

export interface ShopifyPdpSlotSpec {
  /** 1-based Shopify website gallery position (1..15). */
  position: number
  /** Canonical file token / slot code (e.g. E01_HeroFront). */
  slotCode: string
  /** Full human title matching Content Vault & Shopify listing index. */
  title: string
  /** Concise card label. */
  shortTitle: string
  /** Website PDP segment ID. */
  segment: WebsiteMediaSegment
  /** Short segment badge shown on cards. */
  segmentLabel: string
  /** Pinned merchandising card preserved on live Shopify unless explicitly replaced. */
  pinned: boolean
}

export const SHOPIFY_PDP_SEGMENTS: Record<
  WebsiteMediaSegment,
  { id: WebsiteMediaSegment; label: string; shortLabel: string; range: string }
> = {
  full_body: { id: 'full_body', label: 'Full Body & Hero', shortLabel: 'Full Body', range: '#01, #03–#05' },
  model_specs: { id: 'model_specs', label: 'Model Specs Card', shortLabel: 'Model Specs', range: '#02 Pinned' },
  mid_seated: { id: 'mid_seated', label: 'Mid & Seated', shortLabel: 'Mid / Seated', range: '#06–#09' },
  candid_motion: { id: 'candid_motion', label: 'Candid & Motion', shortLabel: 'Candid', range: '#10–#11' },
  closeup_detail: { id: 'closeup_detail', label: 'Close-Ups & USP', shortLabel: 'Close-Ups', range: '#12–#14' },
  infographic: { id: 'infographic', label: 'Infographic & Care', shortLabel: 'Infographic', range: '#15 Pinned' },
}

export const SHOPIFY_PDP_SLOTS: readonly ShopifyPdpSlotSpec[] = [
  { position: 1, slotCode: 'E01_HeroFront', title: '01 · Hero Front (E01)', shortTitle: 'Hero Front', segment: 'full_body', segmentLabel: 'Full Body', pinned: false },
  { position: 2, slotCode: 'ModelSpecs', title: '02 · Model Specs Card', shortTitle: 'Model Specs', segment: 'model_specs', segmentLabel: 'Model Specs', pinned: true },
  { position: 3, slotCode: 'E02_FullBodyFront', title: '03 · Full Body Front (E02)', shortTitle: 'Full Body Front', segment: 'full_body', segmentLabel: 'Full Body', pinned: false },
  { position: 4, slotCode: 'E03_SideProfile', title: '04 · Side Profile 90° (E03)', shortTitle: 'Side Profile 90°', segment: 'full_body', segmentLabel: 'Full Body', pinned: false },
  { position: 5, slotCode: 'E04_StudioBack', title: '05 · Studio Back Turn (E04)', shortTitle: 'Studio Back', segment: 'full_body', segmentLabel: 'Full Body', pinned: false },
  { position: 6, slotCode: 'E05_MidThighFront', title: '06 · Mid-Thigh Atelier Front (E05)', shortTitle: 'Mid-Thigh Front', segment: 'mid_seated', segmentLabel: 'Mid / Seated', pinned: false },
  { position: 7, slotCode: 'E06_MidThighRear', title: '07 · Mid-Thigh Rear Oblique (E06)', shortTitle: 'Mid-Thigh Rear', segment: 'mid_seated', segmentLabel: 'Mid / Seated', pinned: false },
  { position: 8, slotCode: 'E07_SeatedBench', title: '08 · Seated Gallery Bench (E07)', shortTitle: 'Seated Bench', segment: 'mid_seated', segmentLabel: 'Mid / Seated', pinned: false },
  { position: 9, slotCode: 'E08_SeatedPlinth', title: '09 · Seated Plinth / Stool (E08–E09)', shortTitle: 'Seated Plinth', segment: 'mid_seated', segmentLabel: 'Mid / Seated', pinned: false },
  { position: 10, slotCode: 'E10_MotionDrape', title: '10 · Candid Stride & Drape (E10)', shortTitle: 'Motion Drape', segment: 'candid_motion', segmentLabel: 'Candid', pinned: false },
  { position: 11, slotCode: 'E12_EditorialPortrait', title: '11 · Editorial Glance / Portrait (E11–E12)', shortTitle: 'Editorial Portrait', segment: 'candid_motion', segmentLabel: 'Candid', pinned: false },
  { position: 12, slotCode: 'E13_NecklineDetail', title: '12 · USP Neckline / Collar Detail (E13)', shortTitle: 'Neckline Detail', segment: 'closeup_detail', segmentLabel: 'Close-Ups', pinned: false },
  { position: 13, slotCode: 'E14_SleeveHemDetail', title: '13 · USP Sleeve & Hem Detail (E14)', shortTitle: 'Sleeve & Hem', segment: 'closeup_detail', segmentLabel: 'Close-Ups', pinned: false },
  { position: 14, slotCode: 'E15_FabricMacro', title: '14 · USP Fabric Macro Art (E15)', shortTitle: 'Fabric Macro', segment: 'closeup_detail', segmentLabel: 'Close-Ups', pinned: false },
  { position: 15, slotCode: 'Infographic', title: '15 · GSM & Care Infographic / Flatlay', shortTitle: 'Infographic', segment: 'infographic', segmentLabel: 'Infographic', pinned: true },
] as const

const BY_POS = new Map<number, ShopifyPdpSlotSpec>(SHOPIFY_PDP_SLOTS.map(s => [s.position, s]))

export function getShopifySlotMeta(position: number, fallbackSlotCode?: string): ShopifyPdpSlotSpec {
  const known = BY_POS.get(position)
  if (known) return known
  const padded = String(position).padStart(2, '0')
  const code = fallbackSlotCode || `Slot_${padded}`
  return {
    position,
    slotCode: code,
    title: `${padded} · ${code}`,
    shortTitle: code,
    segment: 'full_body',
    segmentLabel: 'Gallery',
    pinned: false,
  }
}

export function normalizeSlotStatus(status: unknown): SlotStatus {
  if (status === 'approved' || status === 'rework' || status === 'rejected' || status === 'in_review') {
    return status
  }
  return 'in_review'
}

/**
 * Single source of truth for Pending / Approved / Rework / Rejected / All counts.
 * Guarantees mathematical invariant: `in_review + approved + rework + rejected === all`.
 */
export function summarizeStatuses<T extends { review: Pick<SlotReview, 'status'> }>(
  items: readonly T[],
): Record<SlotFilter, number> {
  const counts: Record<SlotFilter, number> = {
    in_review: 0,
    approved: 0,
    rework: 0,
    rejected: 0,
    all: 0,
  }
  for (const item of items) {
    const st = normalizeSlotStatus(item.review?.status)
    counts[st] += 1
    counts.all += 1
  }
  return counts
}

export interface SkuGroupableItem {
  key: string
  idempotencyKey: string
  sku: string
  vaultSku?: string
  productTitle: string
  colourName: string
  colourHex: string
  position: number
  review: Pick<SlotReview, 'status'>
}

export interface ColourwaySubGroup<T extends SkuGroupableItem> {
  idempotencyKey: string
  colourName: string
  colourHex: string
  productTitle: string
  /** Strictly ordered by Shopify website upload position (1 → 15). */
  items: T[]
  counts: Record<SlotFilter, number>
}

export interface SkuSectionGroup<T extends SkuGroupableItem> {
  sku: string
  vaultSku: string
  productTitle: string
  colourways: Array<ColourwaySubGroup<T>>
  /** Every item in this SKU across all colourways, ordered by colourway then Shopify position 1 → 15. */
  items: T[]
  counts: Record<SlotFilter, number>
}

/**
 * Segments Content Vault images into distinct sections per SKU, preserving each colourway's
 * exact 1..15 Shopify Website PDP upload order and computing exact per-SKU & per-colourway counts.
 */
export function groupItemsBySku<T extends SkuGroupableItem>(items: readonly T[]): Array<SkuSectionGroup<T>> {
  const skuOrder: string[] = []
  const bySku = new Map<
    string,
    {
      sku: string
      vaultSku: string
      productTitle: string
      cwOrder: string[]
      byCw: Map<string, { colourName: string; colourHex: string; productTitle: string; items: T[] }>
    }
  >()

  for (const item of items) {
    const skuKey = item.sku.toUpperCase()
    let entry = bySku.get(skuKey)
    if (!entry) {
      entry = {
        sku: item.sku,
        vaultSku: item.vaultSku || item.sku,
        productTitle: item.productTitle,
        cwOrder: [],
        byCw: new Map(),
      }
      bySku.set(skuKey, entry)
      skuOrder.push(skuKey)
    }
    let cw = entry.byCw.get(item.idempotencyKey)
    if (!cw) {
      cw = {
        colourName: item.colourName,
        colourHex: item.colourHex,
        productTitle: item.productTitle,
        items: [],
      }
      entry.byCw.set(item.idempotencyKey, cw)
      entry.cwOrder.push(item.idempotencyKey)
    }
    cw.items.push(item)
  }

  return skuOrder.map(skuKey => {
    const entry = bySku.get(skuKey)!
    const colourways: Array<ColourwaySubGroup<T>> = entry.cwOrder.map(idKey => {
      const cw = entry.byCw.get(idKey)!
      // Exact Shopify website upload index order (#01 → #15)
      const ordered = [...cw.items].sort((a, b) => a.position - b.position)
      return {
        idempotencyKey: idKey,
        colourName: cw.colourName,
        colourHex: cw.colourHex,
        productTitle: cw.productTitle,
        items: ordered,
        counts: summarizeStatuses(ordered),
      }
    })
    const allItems = colourways.flatMap(c => c.items)
    return {
      sku: entry.sku,
      vaultSku: entry.vaultSku,
      productTitle: entry.productTitle,
      colourways,
      items: allItems,
      counts: summarizeStatuses(allItems),
    }
  })
}

export interface WebsitePreviewSlotInput {
  position: number
  slotCode: string
  src?: string
  altText?: string
  version?: number
  deltaE00?: number
  status: SlotStatus
}

export interface WebsitePreviewPinnedInput {
  position: number
  src?: string
  label?: string
}

export interface WebsitePreviewCell {
  /** 1-based Shopify PDP gallery index (#01 → #15). */
  position: number
  slotCode: string
  title: string
  shortTitle: string
  segmentLabel: string
  /**
   * 'approved' = approved Content Vault image ready for / live on website
   * 'pinned'   = live Shopify merchandising card (#02 Model Specs, #15 Infographic) kept in place
   * 'pending'  = incoming slot not yet approved (only emitted when includeUnapprovedGaps is true)
   */
  kind: 'approved' | 'pinned' | 'pending'
  src?: string
  altText: string
  version?: number
  deltaE00?: number
  pendingStatus?: SlotStatus
}

/**
 * Builds the exact ordered #01 → #15 website PDP gallery cells for one colourway.
 *
 * - Approved images are placed in their exact 1-based Shopify upload position.
 * - Pinned Shopify merchandising slots (#02 Model Specs, #15 Infographic) are woven into their
 *   real positions when `includePinned` is true and no approved override occupies that slot.
 * - Unapproved incoming slots are excluded by default (reflecting only approved media), or
 *   emitted as explicit slot-gap placeholders when `includeUnapprovedGaps` is true.
 */
export function buildWebsitePreviewSlots(params: {
  slots: readonly WebsitePreviewSlotInput[]
  pinnedSlots?: readonly WebsitePreviewPinnedInput[]
  includePinned?: boolean
  includeUnapprovedGaps?: boolean
}): WebsitePreviewCell[] {
  const { slots, pinnedSlots = [], includePinned = true, includeUnapprovedGaps = false } = params
  const byPos = new Map<number, WebsitePreviewSlotInput>()
  for (const s of slots) {
    byPos.set(s.position, s)
  }
  const pinnedByPos = new Map<number, WebsitePreviewPinnedInput>(pinnedSlots.map(p => [p.position, p]))

  const positions = new Set<number>(byPos.keys())
  if (includePinned) {
    for (const spec of SHOPIFY_PDP_SLOTS) {
      if (spec.pinned) positions.add(spec.position)
    }
  }

  const orderedPositions = Array.from(positions).sort((a, b) => a - b)
  const cells: WebsitePreviewCell[] = []

  for (const pos of orderedPositions) {
    const incoming = byPos.get(pos)
    const meta = getShopifySlotMeta(pos, incoming?.slotCode)

    if (incoming) {
      const normalized = normalizeSlotStatus(incoming.status)
      if (normalized === 'approved') {
        cells.push({
          position: pos,
          slotCode: incoming.slotCode || meta.slotCode,
          title: meta.title,
          shortTitle: meta.shortTitle,
          segmentLabel: meta.segmentLabel,
          kind: 'approved',
          src: incoming.src,
          altText: incoming.altText || meta.title,
          version: incoming.version,
          deltaE00: incoming.deltaE00,
        })
        continue
      }
      if (includeUnapprovedGaps) {
        cells.push({
          position: pos,
          slotCode: incoming.slotCode || meta.slotCode,
          title: meta.title,
          shortTitle: meta.shortTitle,
          segmentLabel: meta.segmentLabel,
          kind: 'pending',
          altText: incoming.altText || meta.title,
          version: incoming.version,
          pendingStatus: normalized,
        })
      }
      continue
    }

    if (includePinned && meta.pinned) {
      const livePinned = pinnedByPos.get(pos)
      cells.push({
        position: pos,
        slotCode: meta.slotCode,
        title: meta.title,
        shortTitle: livePinned?.label || meta.shortTitle,
        segmentLabel: meta.segmentLabel,
        kind: 'pinned',
        src: livePinned?.src,
        altText: livePinned?.label || meta.title,
      })
    }
  }

  return cells
}
