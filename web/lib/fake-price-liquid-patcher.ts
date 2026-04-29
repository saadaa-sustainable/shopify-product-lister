// Patches the 5 live liquid files with fake price overrides using sentinel comments.
//
// Each file must contain:
//   {% comment %} SD_FAKE_PRICE_START {% endcomment %}
//   ... (anything here gets replaced) ...
//   {% comment %} SD_FAKE_PRICE_END {% endcomment %}
//
// On revert, everything between sentinels is replaced with an empty placeholder comment.

export const SENTINEL_START = '{%- comment -%} SD_FAKE_PRICE_START {%- endcomment -%}'
export const SENTINEL_END   = '{%- comment -%} SD_FAKE_PRICE_END {%- endcomment -%}'
export const REVERT_PLACEHOLDER = '\n  {{- /* fake price override removed */ -}}\n'

export interface PatchTarget {
  assetKey: string
  generateContent: (products: PatchProduct[]) => string
}

export interface PatchProduct {
  title: string
  category: 'MEN' | 'WOMEN' | 'UNISEX'
  tag: string
  fakePricePaise: number
  fakeMrpPaise: number
}

// ── Content generators per file ───────────────────────────────────────────────

function buildProductMappings(products: PatchProduct[]): string {
  const lines = products.map(p =>
    `${p.category}|${p.title.toUpperCase()}|${p.fakeMrpPaise}|${p.fakePricePaise};`
  ).join('\n')
  return `\n{%- assign product_mappings = "\n${lines}\n" | split: ";" -%}\n`
}

function buildTagOverride(products: PatchProduct[]): string {
  if (products.length === 0) return REVERT_PLACEHOLDER

  // Deduplicate by tag — one tag maps to one price pair
  const byTag = new Map<string, PatchProduct>()
  for (const p of products) {
    if (!byTag.has(p.tag)) byTag.set(p.tag, p)
  }
  const entries = [...byTag.values()]

  const lines = entries.map((p, i) => {
    const kw = i === 0 ? 'if' : 'elsif'
    return [
      `  {%- ${kw} product.tags contains '${p.tag}' -%}`,
      `    {%- assign override_active        = true -%}`,
      `    {%- assign override_price_cents   = ${p.fakePricePaise} -%}`,
      `    {%- assign override_compare_cents = ${p.fakeMrpPaise} -%}`,
    ].join('\n')
  }).join('\n')

  return [
    '',
    `{%- assign override_active = false -%}`,
    `{%- if product -%}`,
    lines,
    `  {%- endif -%}`,
    `{%- elsif line_item and line_item.product -%}`,
    entries.map((p, i) => {
      const kw = i === 0 ? 'if' : 'elsif'
      return [
        `  {%- ${kw} line_item.product.tags contains '${p.tag}' -%}`,
        `    {%- assign override_active        = true -%}`,
        `    {%- assign override_price_cents   = ${p.fakePricePaise} -%}`,
        `    {%- assign override_compare_cents = ${p.fakeMrpPaise} -%}`,
      ].join('\n')
    }).join('\n'),
    `  {%- endif -%}`,
    `{%- endif -%}`,
    '',
  ].join('\n')
}

function buildSidecartJs(products: PatchProduct[]): string {
  if (products.length === 0) return '\nconst discountedProductData = [];\n'
  const cat = (p: PatchProduct) => p.category === 'MEN' ? 'Men' : p.category === 'WOMEN' ? 'Women' : 'Unisex'
  const mrpRs = (p: PatchProduct) => Math.round(p.fakeMrpPaise / 100)
  const sellRs = (p: PatchProduct) => Math.round(p.fakePricePaise / 100)
  const disc = (p: PatchProduct) => p.fakeMrpPaise > 0
    ? Math.round((1 - p.fakePricePaise / p.fakeMrpPaise) * 100)
    : 0

  const entries = products.map(p =>
    `  { category: '${cat(p)}', name: '${p.title.toUpperCase()}', originalPrice: '${mrpRs(p)}', discountedPrice: ${sellRs(p)}, discount: '${disc(p)}%' }`
  ).join(',\n')

  return `\nconst discountedProductData = [\n${entries}\n];\n`
}

function buildFittoraJs(products: PatchProduct[]): string {
  if (products.length === 0) return '\nconst winterWearConfig = [];\n'
  const entries = products.map(p =>
    `  { keyword: '${p.title.toLowerCase()}', mrp: ${Math.round(p.fakeMrpPaise / 100)}, prelaunch: ${Math.round(p.fakePricePaise / 100)} }`
  ).join(',\n')
  return `\nconst winterWearConfig = [\n${entries}\n];\n`
}

// ── Asset keys for each file ──────────────────────────────────────────────────
// These must match the exact asset keys in the Shopify theme.
// User must add sentinel comments to these files once.

export const PATCH_TARGETS: PatchTarget[] = [
  {
    assetKey: 'snippets/price-list.liquid',
    generateContent: buildTagOverride,
  },
  {
    assetKey: 'snippets/product-card.liquid',
    generateContent: buildProductMappings,
  },
  {
    assetKey: 'snippets/product-info.liquid',
    generateContent: buildProductMappings,
  },
  {
    assetKey: 'snippets/sidecart-strickthrough-price.liquid',
    generateContent: buildSidecartJs,
  },
  {
    assetKey: 'snippets/Fittora-homepage-price-update.liquid',
    generateContent: buildFittoraJs,
  },
]

// ── Core patcher ──────────────────────────────────────────────────────────────

// Find sentinel in content with trim-tolerant matching (handles leading spaces)
function findSentinel(content: string, sentinel: string): number {
  // Try exact match first
  const exact = content.indexOf(sentinel)
  if (exact !== -1) return exact
  // Try trimmed line match (handles ' {% comment %} SD_FAKE_PRICE_START {% endcomment %}')
  const lines = content.split('\n')
  let pos = 0
  for (const line of lines) {
    if (line.trim() === sentinel.trim()) return pos
    pos += line.length + 1
  }
  return -1
}

function findSentinelEnd(content: string, sentinel: string, afterSentinel: string): number {
  // Find the end sentinel — search strictly after the start sentinel
  const startPos = findSentinel(content, SENTINEL_START)
  if (startPos === -1) return -1
  const searchFrom = startPos + SENTINEL_START.length

  const exact = content.indexOf(sentinel, searchFrom)
  if (exact !== -1) return exact

  // Fallback: line-by-line trim match, but only on lines that begin after searchFrom
  const lines = content.split('\n')
  let pos = 0
  for (const line of lines) {
    const lineEnd = pos + line.length + 1
    if (pos > searchFrom && line.trim() === sentinel.trim()) return pos
    pos = lineEnd
  }
  return -1
}

export function patchContent(original: string, injection: string): { patched: string; found: boolean } {
  const startIdx = findSentinel(original, SENTINEL_START)
  const endIdx   = findSentinelEnd(original, SENTINEL_END, SENTINEL_START)
  if (startIdx === -1 || endIdx === -1) {
    return { patched: original, found: false }
  }
  // Find actual end of the START sentinel line
  const afterStart = original.indexOf('\n', startIdx) + 1
  const before = original.slice(0, afterStart)
  const after  = original.slice(endIdx)
  return { patched: before + injection + '\n' + after, found: true }
}

export function revertContent(original: string): { patched: string; found: boolean } {
  return patchContent(original, REVERT_PLACEHOLDER)
}

// Checks if sentinel markers exist in a liquid file
export function hasSentinels(content: string): boolean {
  return findSentinel(content, SENTINEL_START) !== -1 &&
         findSentinelEnd(content, SENTINEL_END, SENTINEL_START) !== -1
}
