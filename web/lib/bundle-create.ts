/**
 * Everything a "Pick Any N" bundle needs, derived rather than typed.
 *
 * Mirrors scripts/create_pick_any_5.py in the theme repo, which created the 26
 * live bundles. Keeping the rules here means the lister produces products that
 * are indistinguishable from those, instead of a second convention.
 */

export const MIN_SLOTS = 2
export const MAX_SLOTS = 6
export { BRAND_VENDOR as VENDOR } from './brand'
export const TEMPLATE_SUFFIX = 'pick-any-5-color-size'

/** Garments whose name implies bottomwear. "kurta" wins over "short". */
const BOTTOMWEAR = ['pant', 'trouser', 'palazzo', 'short', 'jogger', 'pyjama', 'skirt']

/**
 * The wear category a combo carries, e.g. "Women Bottomwear".
 *
 * Deliberately NOT inherited from a member: there, `category_filter_name` is a fit
 * or fabric value ("palazzo", "long kurta"), while every combo on the site carries
 * gender + Topwear/Bottomwear. Copying the member produced tags like
 * "pick any 5 palazzo", which match no collection.
 */
export function categoryOf(title: string): string {
  const t = ` ${title.toLowerCase()} `
  const gender = / men /.test(t) && !/ women /.test(t) ? 'Men' : 'Women'
  const wear = !t.includes('kurta') && BOTTOMWEAR.some(w => t.includes(w)) ? 'Bottomwear' : 'Topwear'
  return `${gender} ${wear}`
}

/**
 * Tags follow the newest live combo (Pick Any 3 Women Sleeveless Top): a page tag,
 * the combo tag, a "more combos" tag, and a category tag from the wear category.
 * No BYOB and no style code — that is the older set, and the two have diverged.
 */
export function tagsFor(slotCount: number, category: string): string[] {
  const tags = [
    `pick any ${slotCount} page`,
    `pick any ${slotCount} color size combo`,
    `more pick any ${slotCount} combos`,
  ]
  if (category.trim()) tags.push(`pick any ${slotCount} ${category.trim().toLowerCase()}`)
  return tags
}

/**
 * Handle for the combo_family metaobject. Without an explicit one Shopify
 * generates a random handle and the admin chip reads "Combo Family #RY9QXACQ".
 * A gendered split shares its style code, so it needs the suffix to avoid a
 * handle collision.
 */
export function familyHandle(slotCount: number, styleCode: string, gender?: string): string {
  const base = `pick-any-${slotCount}-${styleCode.toLowerCase()}`
  return gender ? `${base}-${gender.toLowerCase()}` : base
}

/** The gender a bundle is for, read from its own title. "Women" is the more specific match. */
export function genderOf(title: string): '' | 'Men' | 'Women' {
  if (title.includes('Women ')) return 'Women'
  if (title.includes('Men ')) return 'Men'
  return ''
}

/** A product is a bundle PARENT when it sits on a Pick Any template. */
export function isBundleParent(templateSuffix: string | null | undefined): boolean {
  if (!templateSuffix) return false
  const t = templateSuffix.toLowerCase()
  return t.includes('combo') || t.includes('pick-any')
}

/** Colour = title minus type, for products with no colour name on file. */
export function colourOf(title: string, productType: string | null | undefined): string {
  const strip = (s: string) => s.replace(/^(Women|Men|Unisex)\s+/i, '').trim()
  const clean = strip(title.trim())
  const tail = productType ? strip(productType.trim()) : ''
  if (!tail) return clean
  return clean.replace(tail, '').replace(/\s+/g, ' ').trim() || clean
}

/** Majority vote across a family. A single mis-tagged product cannot decide the bundle. */
export function majority(values: (string | null | undefined)[]): string | null {
  const counts = new Map<string, number>()
  for (const v of values) {
    const s = (v ?? '').trim()
    if (s) counts.set(s, (counts.get(s) ?? 0) + 1)
  }
  let best: string | null = null
  let bestN = 0
  for (const [v, n] of counts) if (n > bestN) { best = v; bestN = n }
  return best
}
