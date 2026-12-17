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

const COLOUR_ALIASES: Record<string, string> = {
  jetblack: 'black',
  mochataupe: 'mesataupe',
  offwhite: 'offwhite',
}

function canonicalColour(s: string): string {
  const n = normaliseColour(s)
  return COLOUR_ALIASES[n] ?? n
}

function matchesCollection(p: TargetProduct, collection?: string): boolean {
  const c = collection?.toUpperCase()
  if (!c) return false
  const title = p.title.trim().toLowerCase()
  const handle = p.handle.trim().toLowerCase()
  const tags = p.tags.map(t => t.trim().toLowerCase())
  const isUnisex =
    /^unisex\b/.test(title) ||
    handle.startsWith('unisex-') ||
    tags.some(t => t === 'unisex' || /-\s*unisex$/.test(t))
  const isWomen =
    /^women\b/.test(title) ||
    handle.startsWith('women-') ||
    tags.some(t => /-\s*women$/.test(t))
  const isMen =
    /^men\b/.test(title) ||
    handle.startsWith('men-') ||
    tags.some(t => /-\s*men$/.test(t))

  if (c === 'UNISEX') return isUnisex
  if (c === 'WOMEN') return isWomen || (tags.includes('women') && !isUnisex && !isMen)
  if (c === 'MEN') return isMen || (tags.includes('men') && !isUnisex && !isWomen)
  return false
}

function narrowByCollection(candidates: TargetProduct[], collection?: string): TargetProduct[] {
  if (candidates.length <= 1 || !collection) return candidates
  const matched = candidates.filter(p => matchesCollection(p, collection))
  return matched.length > 0 ? matched : candidates
}

function hexDistance(a: string, b: string): number {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16))
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16))
  return Math.sqrt(pa.reduce((s, v, i) => s + (v - pb[i]) ** 2, 0))
}
/** Max RGB distance accepted for a hex fallback match. */
export const HEX_TOLERANCE = 12

const colourOf = (p: TargetProduct) => p.colourName ?? p.title.split(/\s[-–—|]\s/).pop() ?? ''

function handleContainsColour(handle: string, colourName: string): boolean {
  const h = `-${handle.toLowerCase()}-`
  const candidates = new Set([slug(colourName)])
  const canon = canonicalColour(colourName)
  if (canon === 'black') candidates.add('black')
  if (canon === 'mesataupe') {
    candidates.add('mesa-taupe')
    candidates.add('mase-taupe')
    candidates.add('mocha-taupe')
  }
  if (canon === 'offwhite') candidates.add('off-white')
  for (const s of candidates) {
    if (s && h.includes(`-${s}-`)) return true
  }
  return false
}

export async function resolveProduct(target: MediaTarget, payload: ListingPayload): Promise<Resolution> {
  const { product, variant } = payload
  const familyCode = product.externalSku.toUpperCase()

  if (product.shopifyProductId) {
    const p = await target.getProduct(numericId(product.shopifyProductId))
    if (!p) {
      if (target.kind !== 'fixture') {
        return { ok: false, error: { code: 'product_not_found', field: 'product.shopifyProductId', message: `Shopify product ${product.shopifyProductId} does not exist` } }
      }
    } else {
      if (!p.tags.some(t => t.toUpperCase() === familyCode))
        return { ok: false, error: { code: 'product_family_mismatch', field: 'product.shopifyProductId', message: `Product ${p.id} is not tagged ${familyCode}` } }
      return { ok: true, product: p, matchedBy: 'product_id' }
    }
  }

  const family = await target.findFamily(familyCode)
  if (family.length) {
    const want = canonicalColour(variant.colourName)
    let rawByName = family.filter(p => canonicalColour(colourOf(p)) === want)
    if (rawByName.length === 0) {
      rawByName = family.filter(p => handleContainsColour(p.handle, variant.colourName))
    }
    const byName = narrowByCollection(rawByName, product.collection)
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
      if (near.length) {
        const bestDist = near[0].d
        const tied = near.filter(x => x.d === bestDist).map(x => x.p)
        const narrowed = narrowByCollection(tied, product.collection)
        if (narrowed.length === 1) return { ok: true, product: narrowed[0], matchedBy: 'family_colour_hex' }
        return { ok: false, error: { code: 'ambiguous_colour', field: 'variant.colourHex', message: `Several ${familyCode} products match ${hex}` } }
      }
    }
  }

  if (product.shopifyHandle) {
    const cSlug = slug(variant.colourName)
    const genderSlug = product.collection ? product.collection.toLowerCase() : ''
    const candidates = [
      `${product.shopifyHandle}-${cSlug}`,
      ...(genderSlug && product.shopifyHandle.startsWith(`${genderSlug}-`)
        ? [`${genderSlug}-${cSlug}-${product.shopifyHandle.slice(genderSlug.length + 1)}`]
        : []),
      product.shopifyHandle,
    ]
    for (const h of candidates) {
      const p = await target.findByHandle(h)
      if (p) return { ok: true, product: p, matchedBy: 'handle' }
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
