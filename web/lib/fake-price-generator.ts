export type Category = 'MEN' | 'WOMEN' | 'UNISEX'

export interface TitleMatchRow {
  kind: 'title'
  category: Category
  name: string           // product title keyword (case-insensitive contains match in liquid)
  basePricePaise: number // selling price in paise  e.g. 69900 = ₹699
  mrpPaise: number       // slashed MRP in paise    e.g. 79900 = ₹799
}

export interface TagMatchRow {
  kind: 'tag'
  tag: string            // Shopify product tag e.g. 'SURNS'
  basePricePaise: number
  mrpPaise: number
}

export type FakePriceRow = TitleMatchRow | TagMatchRow

export interface FakePriceSnippets {
  // For product-card.liquid + price-list.liquid — paste into product_mappings assignment
  productMappingsLiquid: string
  // For price-list.liquid tag-override block — paste inside the override_active if-block
  tagOverrideLiquid: string
  // For sidecart-strickthrough-price.liquid — replace discountedProductData array
  sidecartJs: string
  // For Fittora-homepage-price-update.liquid — replace winterWearConfig array
  fittoraJs: string
}

function categoryJs(cat: Category): string {
  if (cat === 'MEN') return 'Men'
  if (cat === 'WOMEN') return 'Women'
  return 'Unisex'
}

function rupeesStr(paise: number): string {
  return (paise / 100).toFixed(0)
}

function discountPct(basePaise: number, mrpPaise: number): number {
  if (mrpPaise <= 0) return 0
  return Math.round((1 - basePaise / mrpPaise) * 100)
}

export function buildSnippets(rows: FakePriceRow[]): FakePriceSnippets {
  const titleRows = rows.filter((r): r is TitleMatchRow => r.kind === 'title')
  const tagRows   = rows.filter((r): r is TagMatchRow   => r.kind === 'tag')

  // ── product_mappings Liquid (title-based, for product-card + price-list) ──
  const mappingLines = titleRows.map(r =>
    `${r.category}|${r.name.toUpperCase()}|${r.mrpPaise}|${r.basePricePaise};`
  )
  const productMappingsLiquid = mappingLines.length > 0
    ? `{%- assign product_mappings = "\n${mappingLines.join('\n')}\n" | split: ";" -%}`
    : '{%- assign product_mappings = "" | split: ";" -%}'

  // ── Tag-override Liquid block (for price-list.liquid override_active section) ──
  // Generates an if/elsif chain to paste inside the {%- if matched_selling_price == 0 -%} block
  const tagLines = tagRows.map((r, i) => {
    const kw = i === 0 ? 'if' : 'elsif'
    return [
      `  {%- ${kw} product.tags contains '${r.tag}' -%}`,
      `    {%- assign override_active        = true -%}`,
      `    {%- assign override_price_cents   = ${r.basePricePaise} -%}`,
      `    {%- assign override_compare_cents = ${r.mrpPaise} -%}`,
    ].join('\n')
  })
  const tagOverrideLiquid = tagLines.length > 0
    ? [
        `{%- if matched_selling_price == 0 -%}`,
        tagLines.join('\n'),
        `  {%- endif -%}`,
        `{%- endif -%}`,
      ].join('\n')
    : '{{- /* no tag overrides defined */ -}}'

  // ── discountedProductData JS (sidecart shadow-DOM observer) ──
  const sidecartEntries = titleRows.map(r => {
    const pct = discountPct(r.basePricePaise, r.mrpPaise)
    return `  { category: '${categoryJs(r.category)}', name: '${r.name.toUpperCase()}', originalPrice: '${rupeesStr(r.mrpPaise)}', discountedPrice: ${rupeesStr(r.basePricePaise)}, discount: '${pct}%' }`
  })
  const sidecartJs = sidecartEntries.length > 0
    ? `const discountedProductData = [\n${sidecartEntries.join(',\n')}\n];`
    : `const discountedProductData = [];`

  // ── winterWearConfig JS (Fittora homepage roundels) ──
  // Title-based rows only — roundels use keyword match, not tags
  const fittoraEntries = titleRows.map(r =>
    `  { keyword: '${r.name.toLowerCase()}', mrp: ${rupeesStr(r.mrpPaise)}, prelaunch: ${rupeesStr(r.basePricePaise)} }`
  )
  const fittoraJs = fittoraEntries.length > 0
    ? `const winterWearConfig = [\n${fittoraEntries.join(',\n')}\n];`
    : `const winterWearConfig = [];`

  return { productMappingsLiquid, tagOverrideLiquid, sidecartJs, fittoraJs }
}
