/**
 * "Pick Any N" bundles.
 *
 * Legacy bundle products reference `combo_config` metaobjects with
 * `color_size_1 … color_size_6` fields. Each populated field is one slot and
 * holds a newline-separated list of choices:
 *
 *     White | white-solid-regular-fit-cotton-trouser
 *     Black | black-solid-regular-fit-cotton-trouser
 *
 * Newer products reference `combo_family` metaobjects with `pack_size` and
 * `style_code`. Their colour choices come from active products carrying that
 * style-code tag, and their cart path does not use a FlyBundles offer ID.
 */

export const MAX_SLOTS = 6

/** Slot counts that always get a tab, even when nothing uses them yet. */
export const PINNED_SLOT_COUNTS = [2, 3, 5, 6] as const

export interface BundleChoice {
  /** Colour label as merchandising typed it, e.g. "Coffe Brown". */
  color: string
  /** Product handle the colour resolves to. */
  handle: string
}

export interface BundleSlot {
  /** 1-based slot number, matching the `color_size_N` field it came from. */
  index: number
  choices: BundleChoice[]
}

/** A product that a slot's handle resolved to, for the contents view. */
export interface BundleProduct {
  handle: string
  title: string | null
  image: string | null
  status: string | null
  totalInventory: number | null
  /** true when the handle in the metaobject matches no live product. */
  missing: boolean
}

export interface Bundle {
  id: string
  handle: string
  displayName: string
  source: 'combo_config' | 'combo_family'
  /** Family bundles resolve current colours from this product tag at render time. */
  styleCode?: string
  slots: BundleSlot[]
  /** Populated legacy slots or family pack_size — the "N" in Pick Any N. */
  slotCount: number
  /** Legacy member handles; family members are resolved by styleCode at runtime. */
  handles: string[]
  /** Bundle (parent) products referencing this metaobject, if any. */
  parents: BundleParent[]
  /** False when Shopify has more linked products than the list query returned. */
  parentLinksComplete?: boolean
  /** False when the legacy offer map could not be read or verified. */
  themeOfferMapComplete?: boolean
}

export interface BundleParent {
  id: string
  handle: string
  title: string
  status: string
  /** custom.fly_offer_id — empty means the PDP falls back to the theme's hardcoded map. */
  offerId: string
  /** The same handle's entry in the theme's hardcoded offerIdMap, if it has one. */
  themeOfferId: string
  templateSuffix: string | null
  /** The bundle's own marketing image — what a shopper sees on the PDP. */
  image: string | null
  variantId?: string | null
  price?: string | null
  compareAtPrice?: string | null
}

/**
 * A product is a bundle PARENT when it sits on a Pick Any template. Products
 * carrying `custom.combo_config` also include the bundle's own members, and a
 * member must never be offered as a choice inside another bundle.
 */
export function isBundleParent(templateSuffix: string | null | undefined): boolean {
  if (!templateSuffix) return false
  const t = templateSuffix.toLowerCase()
  return t.includes('combo') || t.includes('pick-any')
}

/**
 * Parse one `color_size_N` field.
 *
 * Tolerant on purpose: merchandising edits these by hand in the Shopify admin,
 * so blank lines, missing pipes and stray whitespace are all survivable rather
 * than fatal. A line without a pipe is treated as a bare handle.
 */
export function parseChoices(raw: string | null | undefined): BundleChoice[] {
  if (!raw) return []
  const out: BundleChoice[] = []
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const pipe = trimmed.indexOf('|')
    if (pipe === -1) {
      out.push({ color: '', handle: trimmed })
      continue
    }
    const color = trimmed.slice(0, pipe).trim()
    const handle = trimmed.slice(pipe + 1).trim()
    if (!handle) continue
    out.push({ color, handle })
  }
  return out
}

/** Build the slot list from raw metaobject fields, dropping empty slots. */
export function slotsFromFields(fields: Record<string, string | null>): BundleSlot[] {
  const slots: BundleSlot[] = []
  for (let i = 1; i <= MAX_SLOTS; i++) {
    const choices = parseChoices(fields[`color_size_${i}`])
    if (choices.length > 0) slots.push({ index: i, choices })
  }
  return slots
}

/** Every distinct handle a bundle references, in first-seen order. */
export function handlesOf(slots: BundleSlot[]): string[] {
  const seen = new Set<string>()
  for (const slot of slots) {
    for (const choice of slot.choices) seen.add(choice.handle)
  }
  return [...seen]
}

/**
 * Tabs to show: the pinned counts plus any other count that real data uses, so
 * a legacy "pack of 4" can still be audited instead of silently disappearing.
 */
export function slotCountTabs(bundles: Bundle[]): number[] {
  const counts = new Set<number>(PINNED_SLOT_COUNTS)
  for (const b of bundles) if (b.slotCount > 0) counts.add(b.slotCount)
  return [...counts].sort((a, b) => a - b)
}

/**
 * Serialise choices back into the metaobject's text format. Kept next to the
 * parser so the two can never drift apart.
 */
export function serialiseChoices(choices: BundleChoice[]): string {
  return choices.map(c => (c.color ? `${c.color} | ${c.handle}` : c.handle)).join('\n')
}

/** Metaobject field payload for a set of slots, blanking unused slots. */
export function fieldsFromSlots(slots: BundleSlot[]): { key: string; value: string }[] {
  const byIndex = new Map(slots.map(s => [s.index, s]))
  const fields: { key: string; value: string }[] = []
  for (let i = 1; i <= MAX_SLOTS; i++) {
    const slot = byIndex.get(i)
    fields.push({ key: `color_size_${i}`, value: slot ? serialiseChoices(slot.choices) : '' })
  }
  return fields
}

/**
 * Colour of a member product.
 *
 * These products carry no Color option — each colour is its own product and Size
 * is the only option — but the title is the type with the colour inserted:
 *   "Women Olive Green Airy Linen V-Neck Long Kurta"
 * − "Women       Airy Linen V-Neck Long Kurta"  (product type)
 * = "Olive Green"
 *
 * Falls back to the title when the type does not line up, so the builder always
 * offers something editable rather than a blank field.
 */
export function colourFromTitle(title: string, type: string | null | undefined): string {
  const strip = (s: string) => s.replace(/^(Women|Men|Unisex)\s+/i, '')
  const cleanTitle = strip(title.trim())
  if (!type) return cleanTitle
  const tail = strip(type.trim())
  if (!tail) return cleanTitle
  const colour = cleanTitle.replace(tail, '').replace(/\s+/g, ' ').trim()
  return colour || cleanTitle
}

/** Tags an existing Pick Any parent carries, mirrored so new bundles merchandise identically. */
export function bundleTags(slotCount: number, family: string): string[] {
  const n = slotCount
  const tags = ['BYOB', `pick any ${n} color size combo`]
  const fam = family.trim().toLowerCase()
  if (fam) tags.push(`pick any ${n} ${fam} combo`)
  return tags
}

/** Template whose liquid block holds the hardcoded offer map. */
export const PICK_ANY_TEMPLATE = 'templates/product.pick-any-5-color-size.json'

/**
 * The flyBundles offer id for a bundle can come from either of two places, and a
 * screen that reads only one of them lies:
 *
 *   1. `custom.fly_offer_id` on the product — the new, data-driven way
 *   2. `offerIdMap` hardcoded in the Pick Any template's liquid — where 58 live
 *      bundles still get theirs
 *
 * This pulls (2) out of the raw template file. It is deliberately a regex over the
 * `"handle": "FBT-…"` pairs rather than a JS parse: the map sits inside a JSON
 * string inside a Liquid block, and the pairs are the only shape that matters.
 */
export function parseThemeOfferMap(templateJson: string): Record<string, string> {
  const start = templateJson.indexOf('offerIdMap')
  if (start === -1) return {}
  // Stop at the end of the object literal so a later FBT- reference cannot leak in.
  const end = templateJson.indexOf('}', start)
  const block = templateJson.slice(start, end === -1 ? undefined : end)

  const out: Record<string, string> = {}
  for (const m of block.matchAll(/\\?"([a-z0-9-]+)\\?"\s*:\s*\\?"(FBT-[A-Za-z0-9-]+)\\?"/g)) {
    out[m[1]] = m[2]
  }
  return out
}

/** Where a parent's offer id came from, so the UI can say so honestly. */
export type OfferSource = 'metafield' | 'theme' | 'none'

export function offerFor(parent: Pick<BundleParent, 'offerId' | 'themeOfferId'>): { id: string; source: OfferSource } {
  if (parent.offerId) return { id: parent.offerId, source: 'metafield' }
  if (parent.themeOfferId) return { id: parent.themeOfferId, source: 'theme' }
  return { id: '', source: 'none' }
}

/** Family bundles add directly to cart; legacy bundles need a mapped offer. */
export function hasValidLegacySlots(bundle: Bundle): boolean {
  return bundle.slots.length === bundle.slotCount && bundle.slots.every((slot, index) => slot.index === index + 1 && slot.choices.length > 0)
}

export function isSellable(bundle: Bundle): boolean {
  if (bundle.slotCount < 2 || bundle.slotCount > MAX_SLOTS) return false
  if (bundle.source === 'combo_family') return !!bundle.styleCode && bundle.parents.some(p => p.status === 'ACTIVE')
  if (!hasValidLegacySlots(bundle)) return false
  const activeParents = bundle.parents.filter(p => p.status === 'ACTIVE')
  return activeParents.length > 0 && activeParents.every(p => {
    const titleCount = Number(p.title.match(/Pick Any\s+([2-6])\b/i)?.[1] ?? 0)
    return (!titleCount || titleCount === bundle.slotCount) && offerFor(p).source !== 'none'
  })
}

export type BundleReadiness = 'ready' | 'needs-attention' | 'unknown'

/** Unknown means Shopify did not return enough data to call a bundle broken. */
export function bundleReadiness(bundle: Bundle): BundleReadiness {
  if (bundle.parentLinksComplete === false) return 'unknown'
  if (isSellable(bundle)) return 'ready'
  if (bundle.source === 'combo_config' && bundle.themeOfferMapComplete === false && bundle.parents.some(p => p.status === 'ACTIVE' && !p.offerId)) return 'unknown'
  return 'needs-attention'
}
