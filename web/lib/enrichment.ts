// Rule-based enrichment — runs client-side without any API call.
// Claude Haiku is called via /api/enrich when ANTHROPIC_API_KEY is set (server-side only).

const TOPWEAR = new Set(['t-shirt','tshirt','tee','polo','shirt','top','camisole','tank','blouse','hoodie','sweatshirt','sweater','jacket','kurta','kurti','crop','jersey','henley','cardigan','vest','dress','dresses','gown','jumpsuit','tunic'])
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
  // Garment nouns first: "Short Kurta" and "Short Dress" describe a length, so
  // testing for "short" before them would file both under Shorts.
  if (['kurta','kurti'].some(k => low.includes(k))) return 'Tunics'
  if (low.includes('dress')) return 'Dresses'
  if (low.includes('shirt')) return 'Shirts'
  if (['top','camisole','tank','blouse'].some(k => low.includes(k))) return 'Tops'
  if (low.includes('jeans')) return 'Jeans'
  if (['pant','trouser'].some(k => low.includes(k))) return 'Pants'
  if (/\bshorts\b/.test(low)) return 'Shorts'
  if (low.includes('skirt')) return 'Skirts'
  if (['palazzo','culotte'].some(k => low.includes(k))) return 'Pants'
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

// Every shade that appears in a product title, longest first. Used both to strip
// colour out of the derived product_type and to keep that list in one place.
const COLOUR_WORDS = [
  'salmon pink', 'sky blue', 'olive green', 'navy blue', 'light blue', 'dark blue',
  'mauve pink', 'sea green', 'bottle green', 'dark grey', 'light grey', 'off white',
  'off-white', 'coffee brown', 'wine red', 'mustard yellow',
  'black', 'white', 'ecru', 'grey', 'gray', 'green', 'olive', 'sage', 'pink', 'mauve',
  'blush', 'rose', 'salmon', 'blue', 'navy', 'indigo', 'beige', 'khakhi', 'khaki',
  'sand', 'taupe', 'brown', 'coffee', 'tan', 'maroon', 'wine', 'burgundy', 'yellow',
  'mustard', 'purple', 'lilac', 'lavender', 'red', 'cream', 'peach', 'teal', 'charcoal',
]

/**
 * product_type is the title with the colour taken out:
 *   "Men Black Cotton Pant"  -> "Men Cotton Pant"
 *   "Women Salmon Pink Airy Linen Short Kurta" -> "Women Airy Linen Short Kurta"
 * Returns '' for a blank title so callers can fall back to their own default.
 */
export function productTypeFromTitle(title: string): string {
  let out = ' ' + title.trim() + ' '
  if (!out.trim()) return ''
  for (const colour of COLOUR_WORDS) {
    // Word-bounded so "Tan" never eats the "tan" inside "Tank".
    out = out.replace(new RegExp(`\\s${colour.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s`, 'gi'), ' ')
  }
  return out.replace(/\s+/g, ' ').trim()
}

/**
 * SAADAA's own sub-category list — the twelve values the merchandising sheet
 * allows, and the only ones that may be tagged. This is NOT the same axis as
 * `categoryRule`, whose value is searched against Shopify's product taxonomy
 * ("Dresses in Clothing") to set the Category field.
 *
 * Order matters: garment nouns that contain another noun as a substring must be
 * tested first — "Sweatshirt" contains "shirt", "T-Shirt" contains "shirt", and
 * "Short Kurta" describes a kurta's length, not a pair of shorts.
 */
const SUB_CATEGORY_RULES: Array<[RegExp, SubCategory]> = [
  [/manifestation diary/i,                    'Manifestation Diary'],
  [/tote\s?bag|\btote\b/i,                    'Tote Bag'],
  [/co[\s-]?ord/i,                             'Coord set'],
  [/jacket|waist\s?coat|nehru/i,               'Jacket'],
  [/hoodie|sweatshirt|sweater|fleece|pullover|winter/i, 'Winter wear'],
  [/kurta|kurti/i,                             'Kurta'],
  [/dress/i,                                   'Dress'],
  [/t[\s-]?shirt|\btee\b|polo/i,              'T-Shirt'],
  [/shirt|blouse/i,                            'Shirt'],
  [/\btop\b|camisole|tank|peplum/i,           'Top'],
  [/\bshorts\b/i,                             'Shorts'],
  [/pant|trouser|palazzo|culotte|chino|jeans|legging/i, 'Pant'],
]

export type SubCategory =
  | 'Kurta' | 'Top' | 'Shirt' | 'T-Shirt' | 'Pant' | 'Shorts' | 'Coord set'
  | 'Tote Bag' | 'Dress' | 'Winter wear' | 'Jacket' | 'Manifestation Diary'

/** The store's sub-category for a title, or null when nothing matches. */
export function subCategoryRule(title: string): SubCategory | null {
  for (const [re, sub] of SUB_CATEGORY_RULES) if (re.test(title)) return sub
  return null
}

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
  // Tags use the store's sub-category list; r.category stays on the taxonomy
  // axis and is only used to set the Shopify Category field.
  const sub = subCategoryRule(title)
  if (sub) {
    tags.push(sub)
    if (['Men','Women','Unisex'].includes(r.gender)) tags.push(`${r.gender} ${sub}`)
  }

  const existing = existingTags.split(',').map(t => t.trim()).filter(Boolean)
  const seen = new Set(tags)
  const merged = [...existing.filter(t => !seen.has(t)), ...tags]
  return merged
}
