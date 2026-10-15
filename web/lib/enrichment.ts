import type { IndexedKind, TaxonomyIndex } from '@/lib/taxonomy-index'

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
  // The store files kurtas under "Kurtas & Kurta Sets"; "Tunics" matched Baby & Children's Tunics.
  if (['kurta','kurti'].some(k => low.includes(k))) return 'Kurtas & Kurta Sets'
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
  [/better cotton/i,          ['Fabric - Better Cotton', 'BCO', 'Behtar Cotton']],
  [/airy[\s-]?linen/i,        ['Fabric - Airy Linen', 'ALI']],
  [/flowy[\s-]?linen/i,       ['Fabric - Flowy Linen', 'FLI']],
  [/linen blend/i,            ['Fabric - Linen Blend', 'LIB']],
  [/pure linen|100% linen/i,  ['Fabric - Pure Linen', 'PLI']],
  [/tencel|spandex/i,         ['Fabric - Tencel Spandex', 'TSP']],
  [/twill/i,                  ['Fabric - SAADAA Twill', 'STW']],
  [/denim/i,                  ['Fabric - Denim', 'DEN']],
  [/viscose/i,                ['Fabric - Viscose', 'VIS']],
  [/flat[\s-]?knit/i,         ['Fabric - Flatknit', 'FKN']],
  [/knitwear|\bknit\b/i,      ['Fabric - Knitwear', 'KNI']],
  [/cotton/i,                 ['Fabric - Cotton', 'COT']],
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
  // Shade words from the store's swatch names. Without them "Dark Brown" left
  // "Dark" and "Germen Grey" left "Germen" in the type (SMFHK, 2026-09-22).
  'dark', 'light', 'deep', 'pale', 'german', 'germen', 'mint', 'mocha', 'mousse', 'cement',
  'peacock', 'raspberry', 'jade', 'fawn', 'mesa', 'midnight', 'brinjal', 'turquoise',
  'english', 'hot', 'mango', 'slate', 'powder', 'forest',
]

const wordRe = (w: string) => new RegExp(`\\s${w.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s`, 'gi')

/**
 * product_type is the title with the colour taken out:
 *   "Men Black Cotton Pant"  -> "Men Cotton Pant"
 *   "Women Salmon Pink Airy Linen Short Kurta" -> "Women Airy Linen Short Kurta"
 * `colour` is the row's own colour name (swatch name column); it goes first, whole
 * and word by word, so a shade missing from the word list never stays in the type.
 * Returns '' for a blank title so callers can fall back to their own default.
 */
export function productTypeFromTitle(title: string, colour = ''): string {
  let out = ' ' + title.trim() + ' '
  if (!out.trim()) return ''
  const own = colour.trim() ? [colour, ...colour.trim().split(/\s+/)] : []
  for (const c of [...own, ...COLOUR_WORDS]) {
    // Word-bounded so "Tan" never eats the "tan" inside "Tank".
    out = out.replace(wordRe(c), ' ')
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

/**
 * Master Category axis, and the sub-categories that roll up into each side of
 * it. Derived from the sub-category rather than scanning the title again: a
 * dress, a jacket and a coord set are all topwear, which keyword matching on
 * the title kept getting wrong.
 *
 * Tagged as "Women Topwear" (no apostrophe) to match the live catalogue and the
 * collection rules already built on that tag; the sheet's abbreviations are
 * carried here for the SKU/master work.
 */
export const MASTER_CATEGORY_CODES: Record<string, string> = {
  'Women Topwear': 'WTW',
  'Women Bottomwear': 'WBW',
  'Women Dress': 'WD',
  'Men Topwear': 'MTW',
  'Men Bottomwear': 'MBW',
  'Unisex': 'SU',
  'Saadaa Accessories': 'ACS',
  'Saadaa Home': 'SH',
  'All': 'ALL',
}

const ACCESSORY_SUBS: SubCategory[] = ['Tote Bag', 'Manifestation Diary']
const BOTTOMWEAR_SUBS: SubCategory[] = ['Pant', 'Shorts']

/** Sub Category abbreviations, straight from the sheet. */
export const SUB_CATEGORY_CODES: Record<SubCategory, string> = {
  'Kurta': 'KUR',
  'Top': 'TOP',
  'Shirt': 'SHI',
  'T-Shirt': 'TSH',
  'Pant': 'PAN',
  'Shorts': 'SHO',
  'Coord set': 'COO',
  'Tote Bag': 'TBA',
  'Dress': 'DRS',
  'Winter wear': 'WWR',
  'Jacket': 'JKT',
  'Manifestation Diary': 'MDI',
}

/** 'Topwear' | 'Bottomwear' | 'Accessories', or null when the sub is unknown. */
export function wearTypeFromSub(sub: SubCategory | null): 'Topwear' | 'Bottomwear' | 'Accessories' | null {
  if (!sub) return null
  if (ACCESSORY_SUBS.includes(sub)) return 'Accessories'
  if (BOTTOMWEAR_SUBS.includes(sub)) return 'Bottomwear'
  return 'Topwear'
}

/**
 * The master category label, exactly as it exists in the shared master:
 * "Women Topwear", "Women Dress", "Saadaa Accessories", "Unisex".
 *
 * Dresses are their own master category rather than topwear, and accessories
 * and unisex ignore the gender entirely.
 */
export function masterCategoryTag(gender: string, sub: SubCategory | null): string | null {
  const wear = wearTypeFromSub(sub)
  if (!wear) return null
  if (wear === 'Accessories') return 'Saadaa Accessories'
  if (gender === 'Unisex') return 'Unisex'
  if (gender !== 'Men' && gender !== 'Women') return null
  if (sub === 'Dress' && gender === 'Women') return 'Women Dress'
  return `${gender} ${wear}`
}

/** Master Category abbreviation for the same label. */
export function masterCategoryCode(gender: string, sub: SubCategory | null): string | null {
  const label = masterCategoryTag(gender, sub)
  return label ? MASTER_CATEGORY_CODES[label] ?? null : null
}

/** The store's sub-category for a title, or null when nothing matches. */
export function subCategoryRule(title: string): SubCategory | null {
  for (const [re, sub] of SUB_CATEGORY_RULES) if (re.test(title)) return sub
  return null
}

/**
 * The sheet's "Size Focused" axis: fit, body shape and size band. Fits are
 * tagged "Fit - X" to match the live catalogue; body shapes and size bands are
 * tagged under their own name. Every code comes straight from the sheet.
 *
 * Unlike the other axes a product can match several of these at once — a
 * "Women Plus Size Straight Fit Formal Pant" is both PLS and STR.
 */
const SIZE_FOCUSED: Array<[RegExp, string, string]> = [
  [/\bslim(\s?fit)?\b/i,             'Fit - Slim Fit', 'SLM'],
  [/\bregular(\s?fit)?\b/i,          'Fit - Regular Fit', 'RGL'],
  [/\brelaxed(\s?fit)?\b/i,          'Fit - Relaxed Fit', 'RLX'],
  [/\boversized?(\s?fit)?\b/i,       'Fit - Oversized Fit', 'OVS'],
  [/\bstraight(\s?fit)?\b/i,         'Fit - Straight Fit', 'STR'],
  [/\btapered(\s?fit)?\b/i,          'Fit - Tapered Fit', 'TPR'],
  [/\bwide[\s-]?leg\b/i,             'Fit - Wide Leg', 'WLG'],
  [/\bflared(\s?fit)?\b/i,           'Fit - Flared Fit', 'FLR'],
  [/\bapple\b/i,                     'Apple', 'APP'],
  [/\bpear\b/i,                      'Pear', 'PER'],
  [/\bhourglass\b/i,                 'Hourglass', 'HGL'],
  [/\brectangle\b/i,                 'Rectangle', 'REC'],
  [/\binverted[\s-]?triangle\b/i,    'Inverted Triangle', 'INV'],
  [/\bpetite\b/i,                    'Petite', 'PET'],
  [/\bplus[\s-]?size\b/i,            'Plus Size', 'PLS'],
]

/**
 * Resolves one axis value against the shared master.
 *
 * With no master loaded (unconfigured, offline) the built-in code is used, so
 * tagging degrades to the previous behaviour rather than going silent. With a
 * master loaded it is authoritative: a value retired there is not tagged, and
 * the master's code wins over the built-in one.
 */
function resolveCode(
  index: TaxonomyIndex | undefined,
  kind: IndexedKind,
  masterLabel: string,
  builtInCode: string,
): string | null {
  if (!index) return builtInCode
  return index[kind][masterLabel] ?? null
}

/** Strips our tag prefix to get the label as the master stores it. */
function masterLabelOf(tagLabel: string): string {
  return tagLabel.replace(/^(Fabric|Fit) - /, '')
}

/**
 * Master values with no regex of their own, matched literally by name. This is
 * what makes an addition in the master work without a code change — add
 * "Corduroy/COR" and a title containing "Corduroy" starts carrying it.
 */
function unmatchedMasterTags(
  index: TaxonomyIndex | undefined,
  kind: IndexedKind,
  haystack: string,
  alreadyTagged: Set<string>,
  prefix = '',
): string[] {
  if (!index) return []
  const out: string[] = []
  for (const [label, code] of Object.entries(index[kind])) {
    if (alreadyTagged.has(label) || label.length < 3) continue
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(haystack)) out.push(`${prefix}${label}`, code)
  }
  return out
}

export function fabricTags(title: string, index?: TaxonomyIndex): string[] {
  for (const [re, tags] of FABRICS) {
    if (!re.test(title)) continue
    const [tagLabel, builtInCode, ...extra] = tags
    const code = resolveCode(index, 'fabric', masterLabelOf(tagLabel), builtInCode)
    // Retired in the master — fall through so a still-active fabric can match.
    if (code === null) continue
    return [tagLabel, code, ...extra]
  }
  return unmatchedMasterTags(index, 'fabric', title, new Set(), 'Fabric - ')
}

export function colourTag(title: string): string | null {
  for (const [re, family] of COLOUR_FAMILIES) if (re.test(title)) return family
  return null
}

/**
 * Every Size Focused match across the fit column and the title, as label + code.
 * "Relaxed Fit" -> ['Fit - Relaxed Fit', 'RLX']; a plus-size straight pant
 * returns both pairs.
 */
export function fitTags(fit: string, title = '', index?: TaxonomyIndex): string[] {
  const haystack = `${fit} ${title}`.trim()
  if (!haystack) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const [re, label, builtInCode] of SIZE_FOCUSED) {
    if (!re.test(haystack)) continue
    const masterLabel = masterLabelOf(label)
    const code = resolveCode(index, 'fit', masterLabel, builtInCode)
    if (code === null) continue
    out.push(label, code)
    seen.add(masterLabel)
  }
  out.push(...unmatchedMasterTags(index, 'fit', haystack, seen))
  return out
}

export function suggestTags(
  title: string,
  existingTags = '',
  enriched?: EnrichResult,
  fit = '',
  index?: TaxonomyIndex,
): string[] {
  const r = enriched ?? enrichRule(title)
  // Tags follow the four sheet axes: master category, sub category, fabric and
  // size focused. r.category is a different axis — a Shopify taxonomy name used
  // only to set the Category field — and must never be tagged.
  const sub = subCategoryRule(title)
  const tags = [TOOL_TAG]
  if (['Men','Women','Unisex'].includes(r.gender)) tags.push(r.gender)
  const master = masterCategoryTag(r.gender, sub)
  if (master) {
    const code = resolveCode(index, 'master_category', master, MASTER_CATEGORY_CODES[master] ?? '')
    if (code) tags.push(master, code)
  }
  tags.push(...fabricTags(title, index))
  const colour = colourTag(title)
  if (colour) tags.push(colour)
  tags.push(...fitTags(fit, title, index))
  if (sub) {
    const code = resolveCode(index, 'sub_category', sub, SUB_CATEGORY_CODES[sub])
    // Retired in the master: drop the sub-category and its gendered pair too,
    // otherwise "Women Kurta" outlives the "Kurta" it is derived from.
    if (code) {
      tags.push(sub, code)
      if (['Men','Women','Unisex'].includes(r.gender)) tags.push(`${r.gender} ${sub}`)
    }
  }

  const existing = existingTags.split(',').map(t => t.trim()).filter(Boolean)
  const seen = new Set(tags)
  const merged = [...existing.filter(t => !seen.has(t)), ...tags]
  return merged
}
