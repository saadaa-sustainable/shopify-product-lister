import type { TaxonomyKind, TaxonomyRow } from '@/lib/product-taxonomy'

/**
 * Master Hub — the pure derivations shared by the page, the API routes and the
 * CSV export. No I/O lives here (lib/product-master-data.ts does the reads), so
 * client components can import types and helpers without pulling Supabase in.
 *
 * Mirrors the DAM's Master Hub one-for-one: the product warehouse is the DAM's
 * Shopify-synced `product_master` table, read through the same views.
 */

// ── Rows as the shared Supabase project returns them ─────────────────────────

/** One Shopify variant, as synced by the DAM (`public.product_master`). */
export interface ProductMasterRow {
  id: string
  variant_sku: string
  base_sku: string | null
  color_sku: string | null
  product_title: string | null
  product_type: string | null
  product_url: string | null
  image_url: string | null
  color: string | null
  size: string | null
  selling_price: number | null
  inventory: number | null
  variant_inventory: number | null
  category: string | null
  cat_nom: string | null
  sub_category: string | null
  sub_cat_nom: string | null
  fabric: string | null
  fabric_nom: string | null
  fit: string | null
  fit_nom: string | null
  shopify_status: string | null
  shopify_product_id: string | null
  shopify_variant_id: string | null
  tags: string[] | null
  /** Generated from tags in the DAM database: 'discontinued' | 'continuing' (absent before that migration). */
  discontinue_status?: string | null
  is_active: boolean
  created_at: string | null
  updated_at: string | null
}

/** One product code (base SKU family) — `product_master_families_v2`. */
export interface ProductMasterFamilyRow {
  base_sku: string
  title: string | null
  product_type: string | null
  category: string | null
  cat_nom: string | null
  sub_category: string | null
  sub_cat_nom: string | null
  fabric: string | null
  fabric_nom: string | null
  fit: string | null
  fit_nom: string | null
  status: string | null
  variants: number
  colors: number
  price_min: number | null
  price_max: number | null
  is_working: boolean
  working_variants: number
  working_sub_mapped: number
  working_fabric_mapped: number
  working_fit_mapped: number
  has_sub_category: boolean
  has_fabric: boolean
  has_fit: boolean
  search_text: string
  source_updated_at: string | null
}

/** product_master column a dimension maps products through. */
export type CountKind = 'category' | 'sub_category' | 'fabric' | 'fit'
export const COUNT_KINDS: CountKind[] = ['category', 'sub_category', 'fabric', 'fit']

/** `product_taxonomy_product_counts_v2` — mapped products per taxonomy label. */
export interface ProductTaxonomyCountRow {
  kind: CountKind
  label: string
  product_count: number
}

/** Dimensions derived from Shopify tags — a change here re-scans the warehouse. */
export const PRODUCT_LINKED_KINDS: TaxonomyKind[] = ['sub_category', 'fabric', 'fit']

export interface DimensionTab {
  kind: TaxonomyKind
  tab: string
  title: string
  linked: boolean
  overviewField?: CountKind
  hint: string
}

/**
 * Only the axes that describe products and feed tag abbreviations. The DAM's
 * Master Hub also carries Core Theme and Visual Format (video-workflow
 * vocabularies); those stay in the DAM — the Lister has no use for them.
 */
export const DIMENSION_TABS: DimensionTab[] = [
  { kind: 'sub_category', tab: 'Sub Category Master', title: 'Sub Category', linked: true, overviewField: 'sub_category', hint: 'Shopify-linked — derived from product tags.' },
  { kind: 'fabric', tab: 'Fabric Master', title: 'Fabric Focused', linked: true, overviewField: 'fabric', hint: 'Shopify-linked — derived from product tags.' },
  { kind: 'fit', tab: 'Size Focused Master', title: 'Size / Fit Focused', linked: true, overviewField: 'fit', hint: 'Shopify-linked — derived from product tags.' },
  { kind: 'master_category', tab: 'Master Category', title: 'Master Category', linked: false, overviewField: 'category', hint: 'Derived from the product type by the category rule — reference list.' },
]

export const MASTER_TABS = ['products', ...DIMENSION_TABS.map(d => d.kind), 'errors'] as const
export type MasterTab = (typeof MASTER_TABS)[number]
export const isMasterTab = (v: string | null): v is MasterTab =>
  (MASTER_TABS as readonly string[]).includes(v ?? '')

// ── Overview overlays ────────────────────────────────────────────────────────

export interface OverviewSize {
  sku: string
  size: string
  qty: number | null
}

/** One colour product inside a family — a card in the Overview overlay. */
export interface OverviewItem {
  key: string
  title: string
  color: string | null
  price: number | null
  imageUrl: string | null
  productUrl: string | null
  sizes: OverviewSize[]
  /** Shopify product gid — what a colour-level Discontinue acts on. */
  productId: string | null
  /** Carries the `discontinued` tag in Shopify; undefined when that could not be read. */
  discontinued?: boolean
}

/** One product code carrying a taxonomy value — a card in the tag-wise Overview. */
export interface TagOverviewGroup {
  code: string
  title: string
  colors: number
  variants: number
  priceMin: number | null
  priceMax: number | null
  imageUrl: string | null
  productUrl: string | null
  /** One entry per colour product in the family — rendered on expand. */
  items: OverviewItem[]
}

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL']
export const sizeRank = (s: string) => {
  const i = SIZE_ORDER.indexOf(s.toUpperCase())
  return i === -1 ? 99 : i
}

/** The product_master columns the card photo strip needs. */
export type FamilyImageRow = Pick<ProductMasterRow, 'base_sku' | 'variant_sku' | 'color_sku' | 'product_url' | 'image_url' | 'shopify_status'>

/** Photos a card strip shows; the rest become "+N". */
export const FAMILY_STRIP_MAX = 4

/**
 * Variant rows → product code → one photo per colour product (first FAMILY_STRIP_MAX),
 * ACTIVE colours first — the order of the DAM's product_family_images_v1, so the lead
 * photo matches the DAM card. Colour products are keyed like overviewItems().
 */
export function familyImages(rows: FamilyImageRow[]): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  const colours = new Map<string, Set<string>>()
  const sorted = [...rows].sort((a, b) =>
    Number(b.shopify_status === 'ACTIVE') - Number(a.shopify_status === 'ACTIVE') || a.variant_sku.localeCompare(b.variant_sku))
  for (const row of sorted) {
    const url = row.image_url?.trim()
    if (!url) continue
    const code = row.base_sku?.trim() || row.variant_sku
    const colour = row.product_url ?? row.color_sku ?? row.variant_sku
    const list = (out[code] ??= [])
    const done = colours.get(code) ?? new Set<string>()
    colours.set(code, done)
    if (list.length >= FAMILY_STRIP_MAX || done.has(colour) || list.includes(url)) continue
    done.add(colour)
    list.push(url)
  }
  return out
}

/** Family rows → one card per colour product, sizes folded in, cheapest price wins. */
export function overviewItems(rows: ProductMasterRow[]): OverviewItem[] {
  const items = new Map<string, OverviewItem>()
  for (const row of rows) {
    const key = row.product_url ?? row.color_sku ?? row.variant_sku
    const size = { sku: row.variant_sku, size: row.size ?? '', qty: row.variant_inventory }
    const current = items.get(key)
    if (current) {
      if (row.selling_price != null && (current.price == null || row.selling_price < current.price)) {
        current.price = row.selling_price
      }
      current.sizes.push(size)
      continue
    }
    items.set(key, {
      key,
      title: row.product_title ?? row.variant_sku,
      color: row.color || null,
      price: row.selling_price,
      imageUrl: row.image_url,
      productUrl: row.product_url,
      sizes: [size],
      productId: row.shopify_product_id,
    })
  }
  return [...items.values()].sort((a, b) => a.title.localeCompare(b.title))
}

/**
 * Rows carrying one taxonomy value → one group per product code. The group's
 * image/link come from its highest-inventory variant (the representative).
 */
export function taxonomyOverviewGroups(rows: ProductMasterRow[]): TagOverviewGroup[] {
  type Acc = TagOverviewGroup & { representativeInventory: number; colorKeys: Set<string>; itemKeys: Set<string> }
  const groups = new Map<string, Acc>()

  for (const row of rows) {
    const code = row.base_sku ?? row.variant_sku
    const inventory = row.inventory ?? -1
    const group = groups.get(code) ?? {
      code,
      title: row.product_type || row.product_title || code,
      colors: 0,
      variants: 0,
      priceMin: null,
      priceMax: null,
      imageUrl: row.image_url,
      productUrl: row.product_url,
      items: [],
      representativeInventory: inventory,
      colorKeys: new Set<string>(),
      itemKeys: new Set<string>(),
    }
    group.variants += 1
    if (row.color_sku) group.colorKeys.add(row.color_sku)
    if (row.selling_price != null) {
      group.priceMin = group.priceMin == null ? row.selling_price : Math.min(group.priceMin, row.selling_price)
      group.priceMax = group.priceMax == null ? row.selling_price : Math.max(group.priceMax, row.selling_price)
    }
    if (inventory > group.representativeInventory || (!group.imageUrl && row.image_url)) {
      group.representativeInventory = Math.max(inventory, group.representativeInventory)
      if (row.image_url) group.imageUrl = row.image_url
      if (row.product_url) group.productUrl = row.product_url
    }

    const itemKey = row.product_url ?? row.color_sku ?? row.variant_sku
    const size = { sku: row.variant_sku, size: row.size ?? '', qty: row.variant_inventory }
    if (!group.itemKeys.has(itemKey)) {
      group.itemKeys.add(itemKey)
      group.items.push({
        key: itemKey,
        title: row.product_title ?? row.variant_sku,
        color: row.color || null,
        price: row.selling_price,
        imageUrl: row.image_url,
        productUrl: row.product_url,
        sizes: [size],
        productId: row.shopify_product_id,
      })
    } else {
      group.items.find(item => item.key === itemKey)?.sizes.push(size)
    }
    groups.set(code, group)
  }

  return [...groups.values()]
    .map(group => ({
      code: group.code,
      title: group.title,
      colors: group.colorKeys.size,
      variants: group.variants,
      priceMin: group.priceMin,
      priceMax: group.priceMax,
      imageUrl: group.imageUrl,
      productUrl: group.productUrl,
      items: group.items.sort((a, b) => a.title.localeCompare(b.title)),
    }))
    .sort((a, b) => a.code.localeCompare(b.code))
}

// ── Error Portal ─────────────────────────────────────────────────────────────

export interface TaxonomyError {
  kind: TaxonomyKind
  kindTitle: string
  value: TaxonomyRow
}

/** One product code whose Shopify tags miss ≥1 taxonomy dimension. */
export interface UnmappedFamily {
  base_sku: string
  title: string
  category: string | null
  variants: number
  missing: string[]
}

export type CountsByField = Record<CountKind, Map<string, number>>

export function countsByField(counts: ProductTaxonomyCountRow[]): CountsByField {
  const m: CountsByField = { category: new Map(), sub_category: new Map(), fabric: new Map(), fit: new Map() }
  for (const row of counts) m[row.kind]?.set(row.label, row.product_count)
  return m
}

/** Direction 1: active Shopify-linked values with ZERO mapped products. */
export function taxonomyErrors(taxonomy: TaxonomyRow[], counts: CountsByField): TaxonomyError[] {
  const out: TaxonomyError[] = []
  for (const { kind, title, linked, overviewField } of DIMENSION_TABS) {
    if (!linked || !overviewField) continue
    for (const v of taxonomy) {
      if (v.kind !== kind || !v.is_active) continue
      if ((counts[overviewField].get(v.label) ?? 0) === 0) out.push({ kind, kindTitle: title, value: v })
    }
  }
  return out
}

/** Direction 2: working families whose tags miss a dimension, worst first. */
export function unmappedFamilies(families: ProductMasterFamilyRow[]): UnmappedFamily[] {
  return families
    .filter(family => family.is_working)
    .map(family => ({
      base_sku: family.base_sku,
      title: family.product_type || family.title || family.base_sku,
      category: family.category,
      variants: family.working_variants,
      missing: [
        ...(!family.has_sub_category ? ['Sub Category'] : []),
        ...(!family.has_fabric ? ['Fabric'] : []),
        ...(!family.has_fit ? ['Fit'] : []),
      ],
    }))
    .filter(f => f.missing.length > 0)
    .sort((a, b) => b.missing.length - a.missing.length || a.base_sku.localeCompare(b.base_sku))
}

// ── CSV ──────────────────────────────────────────────────────────────────────

/** Quoted cell; a leading =+-@ gets an apostrophe so spreadsheets don't evaluate it. */
export function csvCell(value: unknown): string {
  if (value == null) return '""'
  const raw = typeof value === 'object' ? JSON.stringify(value) : String(value)
  const safe = /^\s*[=+\-@]/.test(raw) ? `'${raw}` : raw
  return `"${safe.replace(/"/g, '""')}"`
}

export function recordsToCsv(
  columns: ReadonlyArray<{ key: string; label: string }>,
  rows: ReadonlyArray<Record<string, unknown>>,
): string {
  const header = columns.map(column => csvCell(column.label)).join(',')
  const body = rows.map(row => columns.map(column => csvCell(row[column.key])).join(',')).join('\r\n')
  return `﻿${header}${body ? `\r\n${body}` : ''}`
}

/** Columns = the union of keys, in first-seen order. */
export function rowsToCsv(rows: Record<string, unknown>[]): string {
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))]
  return recordsToCsv(columns.map(key => ({ key, label: key })), rows)
}
