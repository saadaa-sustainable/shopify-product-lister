/**
 * "Pick Any N" bundles.
 *
 * The slot count lives in DATA, not in the theme. Each bundle product carries a
 * `custom.combo_config` metafield pointing at a `combo_config` metaobject whose
 * fields are `color_size_1 … color_size_6`. Every non-empty field is one slot the
 * shopper fills, and each field holds a newline-separated list of choices:
 *
 *     White | white-solid-regular-fit-cotton-trouser
 *     Black | black-solid-regular-fit-cotton-trouser
 *
 * So a "Pick Any 5" is simply a combo_config with five populated fields — the
 * PDP template renders however many it finds and hides the rest. Adding a bundle
 * needs no theme edit, which is the whole point of this page.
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
  slots: BundleSlot[]
  /** Number of populated slots — the "N" in Pick Any N. */
  slotCount: number
  /** Distinct handles referenced across every slot. */
  handles: string[]
  /** Bundle (parent) products wearing this combo_config, if any. */
  parents: BundleParent[]
}

export interface BundleParent {
  id: string
  handle: string
  title: string
  status: string
  /** custom.fly_offer_id — empty means the PDP falls back to the theme's hardcoded map. */
  offerId: string
  templateSuffix: string | null
  /** The bundle's own marketing image — what a shopper sees on the PDP. */
  image: string | null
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
