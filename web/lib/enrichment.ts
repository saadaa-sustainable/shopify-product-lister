// Rule-based enrichment — runs client-side without any API call.
// Claude Haiku is called via /api/enrich when ANTHROPIC_API_KEY is set (server-side only).

const TOPWEAR = new Set(['t-shirt','tshirt','tee','polo','shirt','top','camisole','tank','blouse','hoodie','sweatshirt','sweater','jacket','kurta','kurti','crop','jersey','henley','cardigan','vest'])
const BOTTOMWEAR = new Set(['pant','pants','trouser','trousers','jeans','shorts','skirt','palazzo','joggers','legging','leggings','dhoti','salwar','culotte','culottes','churidar'])

export const TOOL_TAG = 'Product Lister Claude Listing'

function hasWord(text: string, word: string): boolean {
  return new RegExp(`\\b${word}\\b`, 'i').test(text)
}

export function genderTag(title: string): 'Men' | 'Women' | 'Unisex' | null {
  const hasWomen  = hasWord(title, 'women') || hasWord(title, 'woman')
  const hasMen    = hasWord(title, 'men') || hasWord(title, 'man')
  const hasUnisex = hasWord(title, 'unisex')
  if (hasUnisex) return 'Unisex'
  if (hasWomen)  return 'Women'
  if (hasMen)    return 'Men'
  return null
}

export function wearTypeRule(title: string): 'Topwear' | 'Bottomwear' | null {
  const low = title.toLowerCase()
  const tokens = new Set(low.match(/[a-z]+/g) ?? [])
  for (const kw of TOPWEAR) { if (low.includes(kw) || tokens.has(kw)) return 'Topwear' }
  for (const kw of BOTTOMWEAR) { if (low.includes(kw) || tokens.has(kw)) return 'Bottomwear' }
  return null
}

export function categoryRule(title: string): string | null {
  const low = title.toLowerCase()
  if (['t-shirt','tshirt','tee'].some(k => low.includes(k))) return 'T-shirts'
  if (low.includes('polo')) return 'Polo Shirts'
  if (['hoodie','sweatshirt'].some(k => low.includes(k))) return 'Hoodies & Sweatshirts'
  if (low.includes('shirt')) return 'Shirts'
  if (['top','camisole','tank','blouse'].some(k => low.includes(k))) return 'Tops'
  if (['pant','trouser'].some(k => low.includes(k))) return 'Pants'
  if (low.includes('jeans')) return 'Jeans'
  if (low.includes('short')) return 'Shorts'
  if (low.includes('skirt')) return 'Skirts'
  if (['palazzo','culotte'].some(k => low.includes(k))) return 'Pants'
  if (low.includes('dress')) return 'Dresses'
  if (['kurta','kurti'].some(k => low.includes(k))) return 'Tunics'
  return null
}

export interface EnrichResult {
  category: string
  gender: string
  wearType: string
}

export function enrichRule(title: string): EnrichResult {
  return {
    category: categoryRule(title) ?? '',
    gender:   genderTag(title) ?? '',
    wearType: wearTypeRule(title) ?? '',
  }
}

// Store conventions, derived from the catalogue: every listed product carries a fabric family
// (label + 3-letter code), a colour family (drives Shop By Colour) and a fit (label + code).
// Longest match first so "Better Cotton" never falls through to plain "Cotton".
const FABRICS: Array<[RegExp, string[]]> = [
  [/better cotton/i,  ['Fabric - Better Cotton', 'BCO', 'Behtar Cotton']],
  [/airy[\s-]?linen/i, ['Fabric - Airy Linen', 'ALI']],
  [/flowy[\s-]?linen/i, ['Fabric - Flowy Linen', 'FLI']],
  [/linen blend/i,    ['Fabric - Linen Blend', 'LIB']],
  [/pure linen|100% linen/i, ['Fabric - Pure Linen', 'PLI']],
  [/twill/i,          ['Fabric - SAADAA Twill', 'STW']],
  [/viscose/i,        ['Fabric - Viscose', 'VIS']],
  [/flat knit|knit/i, ['Fabric - Flat Knit', 'FLK']],
  [/cotton/i,         ['Fabric - Cotton', 'COT']],
]

// Shop By Colour groups shades into families — "Mauve Pink" is Pink, both greys are Grey.
const COLOUR_FAMILIES: Array<[RegExp, string]> = [
  [/\bblack\b/i, 'Black'], [/\bwhite|off[\s-]?white|ecru\b/i, 'White'],
  [/\bgrey|gray\b/i, 'Grey'], [/\bgreen|olive|sage\b/i, 'Green'],
  [/\bpink|mauve|blush|rose\b/i, 'Pink'], [/\bblue|navy|indigo\b/i, 'Blue'],
  [/\bbeige|khakhi|khaki|sand|taupe\b/i, 'Beige'], [/\bbrown|coffee|tan\b/i, 'Brown'],
  [/\bmaroon|wine|burgundy\b/i, 'Maroon'], [/\byellow|mustard\b/i, 'Yellow'],
  [/\bpurple|lilac|lavender\b/i, 'Purple'], [/\bred\b/i, 'Red'],
]

const FIT_CODES: Record<string, string> = {
  'regular fit': 'RGL', 'relaxed fit': 'RLX', 'wide leg': 'WLG', 'straight fit': 'STR',
  'slim fit': 'SLM', 'flared fit': 'FLR', 'oversized fit': 'OVR',
}

export function fabricTags(title: string): string[] {
  for (const [re, tags] of FABRICS) if (re.test(title)) return tags
  return []
}

export function colourTag(title: string): string | null {
  for (const [re, family] of COLOUR_FAMILIES) if (re.test(title)) return family
  return null
}

/** "Relaxed Fit" (or "relaxed") -> ['Fit - Relaxed Fit', 'RLX'] */
export function fitTags(fit: string): string[] {
  const raw = fit.trim().toLowerCase()
  if (!raw) return []
  const key = Object.keys(FIT_CODES).find(k => raw === k || raw === k.replace(' fit', '') || raw.includes(k))
  if (!key) return []
  const label = key === 'wide leg' ? 'Fit - Wide Leg' : `Fit - ${key.replace(/\b\w/g, c => c.toUpperCase())}`
  return [label, FIT_CODES[key]]
}

export function suggestTags(title: string, existingTags = '', enriched?: EnrichResult, fit = ''): string[] {
  const r = enriched ?? enrichRule(title)
  const tags = [TOOL_TAG]
  if (['Men','Women','Unisex'].includes(r.gender)) tags.push(r.gender)
  if (['Men','Women','Unisex'].includes(r.gender) && ['Topwear','Bottomwear'].includes(r.wearType)) {
    tags.push(`${r.gender} ${r.wearType}`)
  }
  tags.push(...fabricTags(title))
  const colour = colourTag(title)
  if (colour) tags.push(colour)
  tags.push(...fitTags(fit))
  if (r.category) tags.push(r.category)

  const existing = existingTags.split(',').map(t => t.trim()).filter(Boolean)
  const seen = new Set(tags)
  const merged = [...existing.filter(t => !seen.has(t)), ...tags]
  return merged
}
