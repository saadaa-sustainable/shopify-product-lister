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

export function suggestTags(title: string, existingTags = '', enriched?: EnrichResult): string[] {
  const r = enriched ?? enrichRule(title)
  const tags = [TOOL_TAG]
  if (['Men','Women','Unisex'].includes(r.gender)) tags.push(r.gender)
  if (['Men','Women','Unisex'].includes(r.gender) && ['Topwear','Bottomwear'].includes(r.wearType)) {
    tags.push(`${r.gender} ${r.wearType}`)
  }
  const existing = existingTags.split(',').map(t => t.trim()).filter(Boolean)
  const seen = new Set(tags)
  const merged = [...existing.filter(t => !seen.has(t)), ...tags]
  return merged
}
