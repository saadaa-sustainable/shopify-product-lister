import { unstable_cache } from 'next/cache'
import { taxonomyClient } from '@/lib/product-taxonomy'
import { familyImages } from '@/lib/master-hub'
import { familyProducts, type WarehouseRow } from '@/lib/discontinue'
import type {
  CountKind,
  FamilyImageRow,
  ProductMasterFamilyRow,
  ProductMasterRow,
  ProductTaxonomyCountRow,
} from '@/lib/master-hub'

/**
 * Reads of the DAM's product warehouse. `product_master` is synced from
 * Shopify twice a day by the DAM; this app only reads it, through the same
 * views the DAM's Master Hub uses, so both hubs always show the same numbers.
 *
 * Every read pages in 1,000s: PostgREST caps one response at 1,000 rows no
 * matter the limit, and the warehouse is ~4k variants.
 */

const PAGE = 1000

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

async function readAll<T>(what: string, page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw new Error(`${what} read failed: ${error.message}`)
    const batch = data ?? []
    rows.push(...batch)
    if (batch.length < PAGE) return rows
  }
}

export function fetchProductMasterFamilies(): Promise<ProductMasterFamilyRow[]> {
  const db = taxonomyClient()
  return readAll('product_master_families_v2', (from, to) =>
    db.from('product_master_families_v2').select('*').order('base_sku').range(from, to),
  )
}

/**
 * Product code → colour photos for the Master Hub cards. Same source as the DAM's
 * product_family_images_v1 (product_master.image_url, synced from Shopify), so no
 * Shopify call per page load. The warehouse syncs twice a day; 15 min cache.
 */
export const fetchFamilyImages = unstable_cache(async () => {
  const db = taxonomyClient()
  const rows = await readAll<FamilyImageRow>('product family images', (from, to) =>
    db.from('product_master').select('base_sku,variant_sku,color_sku,product_url,image_url,shopify_status')
      .eq('is_active', true).neq('shopify_status', 'ARCHIVED').not('image_url', 'is', null)
      .order('variant_sku').range(from, to),
  )
  return familyImages(rows)
}, ['master-hub-family-images-v1'], { revalidate: 900 })

export function fetchProductTaxonomyCounts(): Promise<ProductTaxonomyCountRow[]> {
  const db = taxonomyClient()
  return readAll('product_taxonomy_product_counts_v2', (from, to) =>
    db.from('product_taxonomy_product_counts_v2').select('*').order('kind').order('label').range(from, to),
  )
}

/** Every variant of one product code; falls back to a lone variant SKU. */
export async function fetchProductFamilyRows(baseSku: string, includeArchived = false): Promise<ProductMasterRow[]> {
  const db = taxonomyClient()
  const rows = await readAll<ProductMasterRow>('product family', (from, to) => {
    let q = db.from('product_master').select('*').eq('base_sku', baseSku)
    if (!includeArchived) q = q.eq('is_active', true).neq('shopify_status', 'ARCHIVED')
    return q.order('variant_sku').range(from, to)
  })
  if (rows.length) return rows

  let fallback = db.from('product_master').select('*').eq('variant_sku', baseSku)
  if (!includeArchived) fallback = fallback.eq('is_active', true).neq('shopify_status', 'ARCHIVED')
  const { data, error } = await fallback.order('variant_sku')
  if (error) throw new Error(`product family fallback read failed: ${error.message}`)
  return (data ?? []) as ProductMasterRow[]
}

/** Working variants carrying one taxonomy value; plus-size split duplicates excluded. */
export async function fetchProductRowsForTaxonomy(field: CountKind, label: string): Promise<ProductMasterRow[]> {
  const db = taxonomyClient()
  const rows = await readAll<ProductMasterRow>('product taxonomy detail', (from, to) =>
    db.from('product_master').select('*')
      .eq(field, label).eq('is_active', true).neq('shopify_status', 'ARCHIVED')
      .order('variant_sku').range(from, to),
  )
  return rows.filter(
    row => !/plus size/i.test(row.product_type ?? '') && !/plus size/i.test(row.product_title ?? ''),
  )
}

/** Every product_master row (active + inactive) — the CSV export. */
export function fetchProductMasterRows(): Promise<ProductMasterRow[]> {
  const db = taxonomyClient()
  return readAll('product_master', (from, to) =>
    db.from('product_master').select('*').order('variant_sku').range(from, to),
  )
}

const DISCONTINUE_COLUMNS = 'shopify_product_id,base_sku,color_sku,variant_sku,product_title,color,shopify_status'

/**
 * Variant rows the Discontinue control resolves products from — one code, or
 * the whole warehouse. Archived colours are included (a discontinued code is
 * discontinued in full); rows Shopify no longer has (is_active = false) are not.
 */
export function fetchDiscontinueRows(baseSku?: string): Promise<WarehouseRow[]> {
  const db = taxonomyClient()
  return readAll<WarehouseRow>('discontinue products', (from, to) => {
    let q = db.from('product_master').select(DISCONTINUE_COLUMNS).eq('is_active', true).not('shopify_product_id', 'is', null)
    if (baseSku) q = q.eq('base_sku', baseSku)
    return q.order('variant_sku').range(from, to)
  })
}

/** Every colour product by style code, for the board's badges; same 15 min cache as the photos. */
export const fetchFamilyProducts = unstable_cache(
  async () => familyProducts(await fetchDiscontinueRows()),
  ['master-hub-family-products-v1'], { revalidate: 900 },
)

/**
 * After a Discontinue / Revert: copy each product's new Shopify tag list into product_master.tags,
 * so its discontinue_status column (generated from the tags) changes now instead of at the DAM's
 * next twice-daily sync. Shopify stays the source: the sync writes the same list again.
 * Never throws — a failed copy is reported and the next sync fixes it.
 */
export async function mirrorProductTags(tags: ReadonlyMap<string, string[]>): Promise<{ products: number; error: string | null }> {
  const db = taxonomyClient()
  const entries = [...tags]
  const errors: string[] = []
  let products = 0
  for (let i = 0; i < entries.length; i += 10) {
    const results = await Promise.all(entries.slice(i, i + 10).map(([id, list]) =>
      db.from('product_master').update({ tags: list }).eq('shopify_product_id', id).then(r => r.error)))
    for (const error of results) {
      if (error) errors.push(error.message)
      else products += 1
    }
  }
  return { products, error: errors.length ? errors.slice(0, 3).join('; ') : null }
}
