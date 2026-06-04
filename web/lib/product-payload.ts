import type { ProductRow } from '@/context/wizard'
import type { BrandConfig } from './brands/types'

function safeStr(val: string | undefined, fallback = ''): string {
  if (!val) return fallback
  const s = val.trim()
  return s === 'nan' || s === 'NaN' ? fallback : s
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

function splitVals(s?: string): string[] {
  const v = safeStr(s)
  return v ? v.split(',').map(x => x.trim()).filter(Boolean) : []
}

function readOptions(row: ProductRow, brand: BrandConfig) {
  if (brand.variants === 'size+fabric') {
    const o1 = { name: safeStr(row.option1_name, 'Size'),   values: splitVals(row.option1_values) }
    const o2 = { name: safeStr(row.option2_name, 'Fabric'), values: splitVals(row.option2_values) }
    return [o1, o2].filter(o => o.values.length > 0)
  }
  const o1 = { name: safeStr(row.option_name, 'Size'), values: splitVals(row.option_values) }
  return o1.values.length ? [o1] : []
}

interface Variant {
  option1: string
  option2?: string
  sku: string
  weight: number
  weight_unit: 'g'
  price?: string
  compare_at_price?: string
  inventory_management: 'shopify'
  inventory_policy: 'deny'
}

export interface ProductPayload {
  title: string
  body_html: string
  product_type: string
  tags: string
  status: 'draft'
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
  brand: BrandConfig,
  generatedSkuMap?: Record<string, string>,
): ProductPayload {
  const title       = safeStr(row.product_name)
  const description = safeStr(row.description)
  const productType = safeStr(row.product_type)
  const vendor      = safeStr(row.vendor)
  const skuRaw      = safeStr(row.sku)
  const weightsRaw  = safeStr(row.variant_weights)
  const priceRaw    = safeStr(row.base_price || row.price, '0.00')
  const capRaw      = safeStr(row.compare_at_price)
  const metaDesc    = safeStr(row.meta_description)

  if (!title) throw new Error('product_name is required')

  const opts = readOptions(row, brand)
  // option1 (sizes) drives weight/price maps; option2 (fabrics) is a plain dimension.
  const sizeVals   = opts.length ? opts[0].values : []
  const fabricVals = opts.length > 1 ? opts[1].values : ['']

  // SKU resolution. Manual brands apply the single raw sku verbatim to every variant
  // (no -size suffix). Auto brands keep the existing map-or-generated behavior.
  const skuMap: Record<string, string> = brand.sku === 'manual'
    ? {}
    : skuRaw
      ? parseSkuMap(skuRaw, sizeVals)
      : generatedSkuMap ?? parseSkuMap('', sizeVals)
  const weightMap = parseWeightMap(weightsRaw)
  const priceMap  = parsePriceMap(priceRaw, sizeVals)
  const capMap    = capRaw ? parsePriceMap(capRaw, sizeVals) : {}

  let variants: Variant[]
  if (opts.length > 0) {
    variants = []
    for (const size of sizeVals) {
      for (const fabric of fabricVals) {
        const v: Variant = {
          option1: size,
          sku: brand.sku === 'manual' ? skuRaw : (skuMap[size] ?? ''),
          weight: toGrams(weightMap[size] ?? 0),
          weight_unit: 'g',
          inventory_management: 'shopify',
          inventory_policy: 'deny',
        }
        if (fabric) v.option2 = fabric
        if (priceMap[size]) v.price = priceMap[size]
        if (capMap[size]) v.compare_at_price = capMap[size]
        variants.push(v)
      }
    }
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

  let body = plaintextToHtml(description)
  if (brand.descriptionFooter) body += brand.descriptionFooter

  const payload: ProductPayload = {
    title,
    body_html: body,
    product_type: productType || suggestedCategory,
    tags: enrichedTags.join(', '),
    status: 'draft',
    variants,
    _suggested_category: suggestedCategory,
  }

  if (vendor) payload.vendor = vendor
  if (opts.length) payload.options = opts.map(o => ({ name: o.name, values: o.values }))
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
