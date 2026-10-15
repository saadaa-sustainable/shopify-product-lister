import type { ProductRow } from '@/context/wizard'
import { productTypeFromTitle } from '@/lib/enrichment'

function safeStr(val: string | undefined, fallback = ''): string {
  if (!val) return fallback
  const s = val.trim()
  return s === 'nan' || s === 'NaN' ? fallback : s
}

/** The row's swatch colour name (same columns sku-generator reads). */
export function rowColour(row: ProductRow): string {
  return safeStr(row['metafield_custom.product_variant_name'] ?? row['metafield_custom_product_variant_name'])
}

function toGrams(value: number): number {
  if (value <= 0) return 0
  return value < 10 ? value * 1000 : value
}

export function parseSkuMap(skuStr: string, optionValues: string[]): Record<string, string> {
  const map: Record<string, string> = {}
  if (!skuStr) return map

  if (skuStr.includes(':')) {
    for (const pair of skuStr.split(',')) {
      const idx = pair.indexOf(':')
      if (idx !== -1) map[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim()
    }
    return map
  }

  if (skuStr.includes(',')) {
    const parts = skuStr.split(',').map(p => p.trim()).filter(Boolean)
    if (parts.length === optionValues.length) {
      optionValues.forEach((v, i) => { map[v] = parts[i] })
      return map
    }
  }

  optionValues.forEach(v => { map[v] = `${skuStr}-${v}` })
  return map
}

export function parseWeightMap(weightsStr: string): Record<string, number> {
  const map: Record<string, number> = {}
  if (!weightsStr) return map
  for (const pair of weightsStr.split(',')) {
    const idx = pair.indexOf(':')
    if (idx !== -1) {
      const key = pair.slice(0, idx).trim()
      const val = parseFloat(pair.slice(idx + 1).trim())
      if (!isNaN(val)) map[key] = val
    }
  }
  return map
}

export function parsePriceMap(priceStr: string, optionValues: string[]): Record<string, string> {
  const map: Record<string, string> = {}
  if (!priceStr) return map

  if (priceStr.includes(':')) {
    for (const pair of priceStr.split(',')) {
      const idx = pair.indexOf(':')
      if (idx !== -1) map[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim()
    }
    return map
  }

  if (priceStr.includes(',')) {
    const parts = priceStr.split(',').map(p => p.trim()).filter(Boolean)
    if (parts.length === optionValues.length) {
      optionValues.forEach((v, i) => { map[v] = parts[i] })
      return map
    }
  }

  optionValues.forEach(v => { map[v] = priceStr })
  return map
}

function plaintextToHtml(text: string): string {
  if (!text) return ''
  if (text.includes('<') && text.includes('>')) return text
  const paragraphs = text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
  if (!paragraphs.length) return ''
  return paragraphs.map(para => {
    const lines = para.split('\n').map(l => l.trim()).filter(Boolean)
    return `<p>${lines.join('<br>')}</p>`
  }).join('')
}

interface Variant {
  option1: string
  sku: string
  weight: number
  weight_unit: 'g'
  price?: string
  compare_at_price?: string
  inventory_management: 'shopify'
  inventory_policy: 'deny'
}

/** New products land on the pre-launch PDP template unless told otherwise. */
export const DEFAULT_TEMPLATE_SUFFIX = 'pre-launch'

export interface ProductPayload {
  title: string
  body_html: string
  product_type: string
  tags: string
  status: 'draft'
  /** '' means Shopify's default product template. */
  template_suffix: string
  variants: Variant[]
  options?: { name: string; values: string[] }[]
  vendor?: string
  metafields?: { namespace: string; key: string; value: string; type: string }[]
  _suggested_category?: string
}

export function buildProductPayload(
  row: ProductRow,
  suggestedCategory: string,
  enrichedTags: string[],
  generatedSkuMap?: Record<string, string>,
  templateSuffix: string = DEFAULT_TEMPLATE_SUFFIX,
): ProductPayload {
  const title       = safeStr(row.product_name)
  const description = safeStr(row.description)
  const productType = safeStr(row.product_type)
  const vendor      = safeStr(row.vendor)
  const optionName  = safeStr(row.option_name, 'Size')
  const optionVals  = safeStr(row.option_values)
  const skuRaw      = safeStr(row.sku)
  const weightsRaw  = safeStr(row.variant_weights)
  const priceRaw    = safeStr(row.base_price || row.price, '0.00')
  const capRaw      = safeStr(row.compare_at_price)
  const metaDesc    = safeStr(row.meta_description)

  if (!title) throw new Error('product_name is required')

  const values = optionVals ? optionVals.split(',').map(v => v.trim()).filter(Boolean) : []
  const skuMap: Record<string, string> = skuRaw
    ? parseSkuMap(skuRaw, values)
    : generatedSkuMap ?? parseSkuMap('', values)
  const weightMap = parseWeightMap(weightsRaw)
  const priceMap  = parsePriceMap(priceRaw, values)
  const capMap    = capRaw ? parsePriceMap(capRaw, values) : {}

  let variants: Variant[]
  if (values.length > 0) {
    variants = values.map(val => {
      const v: Variant = {
        option1: val,
        sku: skuMap[val] ?? '',
        weight: toGrams(weightMap[val] ?? 0),
        weight_unit: 'g',
        inventory_management: 'shopify',
        inventory_policy: 'deny',
      }
      if (priceMap[val]) v.price = priceMap[val]
      if (capMap[val]) v.compare_at_price = capMap[val]
      return v
    })
  } else {
    const singleVariant: Variant = {
      option1: 'Default',
      sku: skuRaw,
      weight: 0,
      weight_unit: 'g',
      price: priceRaw || '0.00',
      inventory_management: 'shopify',
      inventory_policy: 'deny',
    }
    if (capRaw) singleVariant.compare_at_price = capRaw
    variants = [singleVariant]
  }

  const payload: ProductPayload = {
    title,
    body_html: plaintextToHtml(description),
    // product_type is the title minus its colour ("Men Black Cotton Pant" ->
    // "Men Cotton Pant"); the sheet column and the AI category are fallbacks.
    product_type: productTypeFromTitle(title, rowColour(row)) || productType || suggestedCategory,
    tags: enrichedTags.join(', '),
    status: 'draft',
    template_suffix: templateSuffix,
    variants,
    _suggested_category: suggestedCategory,
  }

  if (vendor) payload.vendor = vendor
  if (values.length > 0) payload.options = [{ name: optionName, values }]
  if (metaDesc) {
    payload.metafields = [{
      namespace: 'global',
      key: 'description_tag',
      value: metaDesc,
      type: 'single_line_text_field',
    }]
  }

  return payload
}

export function metafieldColumns(row: ProductRow): Array<{ col: string; ns: string; key: string; raw: string }> {
  const out: Array<{ col: string; ns: string; key: string; raw: string }> = []
  for (const [col, raw] of Object.entries(row)) {
    if (!col.startsWith('metafield_')) continue
    if (!raw || raw === 'nan') continue
    const rest = col.slice('metafield_'.length)
    const dotIdx = rest.indexOf('.')
    const ns  = dotIdx !== -1 ? rest.slice(0, dotIdx) : 'custom'
    const key = dotIdx !== -1 ? rest.slice(dotIdx + 1) : rest
    out.push({ col, ns, key, raw })
  }
  return out
}
