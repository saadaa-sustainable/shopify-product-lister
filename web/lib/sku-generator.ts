export interface SkuGenerationResult {
  skus: Record<string, string>
  error?: string
}

export function colorAbbr(colorName: string): string {
  const words = colorName.trim().split(/\s+/).filter(Boolean)
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return words.map(w => w[0].toUpperCase()).join('')
}

export function extractTagPrefix(tags: string): string | null {
  const parts = tags.split(',').map(t => t.trim())
  const match = parts.find(t => /^(SD|SM|SU)[A-Z]{2,}$/.test(t.trim().toUpperCase()) && /^[A-Z]+$/.test(t.trim()))
  return match ? match.toUpperCase() : null
}

export function generateSkus({
  tags,
  optionValues,
  colorName,
}: {
  tags: string
  optionValues: string[]
  colorName: string
}): SkuGenerationResult {
  const prefix = extractTagPrefix(tags)
  if (!prefix) return { skus: {}, error: 'no SD/SM/SU tag found in product tags' }
  if (!colorName.trim()) return { skus: {}, error: 'cannot determine color for SKU — add metafield_custom.product_variant_name or ensure product title contains a color word' }

  const abbr = colorAbbr(colorName)
  const skus: Record<string, string> = {}
  for (const size of optionValues) {
    skus[size] = `${prefix}${abbr}_${size.toUpperCase()}`
  }
  return { skus }
}

export function resolveColorName(row: Record<string, string>): string {
  const variantName = row['metafield_custom.product_variant_name'] ?? row['metafield_custom_product_variant_name'] ?? ''
  if (variantName.trim()) return variantName.trim()
  const title = (row.product_name ?? '').trim()
  const words = title.split(/\s+/).filter(Boolean)
  return words[words.length - 1] ?? ''
}
