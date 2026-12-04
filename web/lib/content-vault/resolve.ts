import type { FieldError, ListingPayload } from './contract'
import { normaliseHex, numericId, type MediaTarget, type TargetProduct } from './media-target'

/**
 * Finds the ONE existing Shopify product for a Vault style × colourway. Never creates one.
 * Order (first hit wins):
 *   1. product.shopifyProductId (from the Vault's skuColourProductIdMap / skuProductIdMap / shopifyProductIds)
 *   2. family tag = product.externalSku (alias already applied, e.g. SMDPT → SMPPT), then colour:
 *        a. normalised colour name (custom.product_variant_name, else the title suffix)
 *        b. colour hex within tolerance (custom.product_variant_value)
 *   3. handle: `${shopifyHandle}-${colour-slug}`, then `${shopifyHandle}` itself
 * Any ambiguity (two products tie) is a rejection, never a guess.
 */

export type Resolution =
  | { ok: true; product: TargetProduct; matchedBy: 'product_id' | 'family_colour_name' | 'family_colour_hex' | 'handle' }
  | { ok: false; error: FieldError }

export const normaliseColour = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function hexDistance(a: string, b: string): number {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16))
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16))
  return Math.sqrt(pa.reduce((s, v, i) => s + (v - pb[i]) ** 2, 0))
}
/** Max RGB distance accepted for a hex fallback match. */
export const HEX_TOLERANCE = 12

const colourOf = (p: TargetProduct) => p.colourName ?? p.title.split(/\s[-–—|]\s/).pop() ?? ''

export async function resolveProduct(target: MediaTarget, payload: ListingPayload): Promise<Resolution> {
  const { product, variant } = payload
  const familyCode = product.externalSku.toUpperCase()

  if (product.shopifyProductId) {
    const p = await target.getProduct(numericId(product.shopifyProductId))
    if (!p) return { ok: false, error: { code: 'product_not_found', field: 'product.shopifyProductId', message: `Shopify product ${product.shopifyProductId} does not exist` } }
    if (!p.tags.some(t => t.toUpperCase() === familyCode))
      return { ok: false, error: { code: 'product_family_mismatch', field: 'product.shopifyProductId', message: `Product ${p.id} is not tagged ${familyCode}` } }
    return { ok: true, product: p, matchedBy: 'product_id' }
  }

  const family = await target.findFamily(familyCode)
  if (family.length) {
    const want = normaliseColour(variant.colourName)
    const byName = family.filter(p => normaliseColour(colourOf(p)) === want)
    if (byName.length === 1) return { ok: true, product: byName[0], matchedBy: 'family_colour_name' }
    if (byName.length > 1)
      return { ok: false, error: { code: 'ambiguous_colour', field: 'variant.colourName', message: `${byName.length} ${familyCode} products are "${variant.colourName}"` } }

    const hex = normaliseHex(variant.colourHex)
    if (hex) {
      const near = family
        .filter(p => p.colourHex)
        .map(p => ({ p, d: hexDistance(hex, p.colourHex as string) }))
        .filter(x => x.d <= HEX_TOLERANCE)
        .sort((a, b) => a.d - b.d)
      if (near.length === 1 || (near.length > 1 && near[0].d < near[1].d)) return { ok: true, product: near[0].p, matchedBy: 'family_colour_hex' }
      if (near.length > 1)
        return { ok: false, error: { code: 'ambiguous_colour', field: 'variant.colourHex', message: `Several ${familyCode} products match ${hex}` } }
    }
  }

  if (product.shopifyHandle) {
    for (const h of [`${product.shopifyHandle}-${slug(variant.colourName)}`, product.shopifyHandle]) {
      const p = await target.findByHandle(h)
      if (p && p.tags.some(t => t.toUpperCase() === familyCode)) return { ok: true, product: p, matchedBy: 'handle' }
    }
  }

  return {
    ok: false,
    error: {
      code: 'product_not_found',
      field: 'variant',
      message: family.length
        ? `No ${familyCode} product is in colour "${variant.colourName}" (${variant.colourHex}). Create the colour in the Lister first.`
        : `No Shopify product is tagged ${familyCode}. Create the product in the Lister first.`,
    },
  }
}
